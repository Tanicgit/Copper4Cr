#!/usr/bin/env python3
"""Native messaging host that gives the Copper MV3 extension raw UDP access.

Messages are length-prefixed JSON (Chrome native messaging format):
  extension -> host: bind, send, close
  host -> extension: bound, receive, receiveError, sent, error, closed
Datagram payloads are base64 encoded because native messaging only carries JSON.
"""

import base64
import json
import socket
import struct
import sys
import threading


class UdpBridge:
    def __init__(self):
        self.clients = {}
        self.clients_lock = threading.Lock()
        self.write_lock = threading.Lock()

    def write(self, message):
        data = json.dumps(message, separators=(",", ":")).encode("utf-8")
        with self.write_lock:
            sys.stdout.buffer.write(struct.pack("<I", len(data)))
            sys.stdout.buffer.write(data)
            sys.stdout.buffer.flush()

    def read_message(self):
        prefix = sys.stdin.buffer.read(4)
        if not prefix:
            return None
        if len(prefix) < 4:
            raise EOFError("incomplete native message header")

        length = struct.unpack("<I", prefix)[0]
        chunks = []
        remaining = length
        while remaining > 0:
            chunk = sys.stdin.buffer.read(remaining)
            if not chunk:
                raise EOFError("incomplete native message body")
            chunks.append(chunk)
            remaining -= len(chunk)
        return json.loads(b"".join(chunks).decode("utf-8"))

    def run(self):
        while True:
            try:
                message = self.read_message()
            except (EOFError, ValueError, OSError):
                break
            if message is None:
                break
            try:
                self.handle(message)
            except Exception as exc:  # keep the host alive on single bad messages
                self.write({
                    "type": "error",
                    "clientKey": message.get("clientKey"),
                    "error": str(exc),
                })

        with self.clients_lock:
            keys = list(self.clients.keys())
        for key in keys:
            self.close({"clientKey": key}, respond=False)

    def handle(self, message):
        kind = message.get("type")
        if kind == "bind":
            self.bind(message)
        elif kind == "send":
            self.send(message)
        elif kind == "close":
            self.close(message)
        else:
            raise ValueError("unknown message type: %s" % kind)

    def bind(self, message):
        key = message.get("clientKey")
        if key is None:
            return
        self.close({"clientKey": key}, respond=False)

        client = {
            "sockets": {},
            "threads": [],
            "stop": threading.Event(),
        }
        with self.clients_lock:
            self.clients[key] = client

        port = None
        errors = []
        for family in ("ipv4", "ipv6"):
            sock = None
            try:
                sock = self.create_socket(family)
                sock.bind(("::" if family == "ipv6" else "0.0.0.0", 0))
                sock.settimeout(0.5)
                client["sockets"][family] = sock
                if family == "ipv4":
                    port = sock.getsockname()[1]
                thread = threading.Thread(
                    target=self.receive_loop,
                    args=(key, family, sock, client["stop"]),
                    daemon=True,
                )
                client["threads"].append(thread)
                thread.start()
            except OSError as exc:
                if sock is not None:
                    try:
                        sock.close()
                    except OSError:
                        pass
                errors.append("%s: %s" % (family, exc))

        ok = port is not None
        self.write({
            "type": "bound",
            "clientKey": key,
            "ok": ok,
            "port": port or 0,
            "error": "; ".join(errors) if errors else None,
        })
        if not ok:
            self.close({"clientKey": key}, respond=False)

    def create_socket(self, family):
        if family == "ipv6":
            sock = socket.socket(socket.AF_INET6, socket.SOCK_DGRAM)
            try:
                sock.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
            except OSError:
                pass
            return sock
        return socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    def receive_loop(self, key, family, sock, stop_event):
        while not stop_event.is_set():
            try:
                data, address = sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                if not stop_event.is_set():
                    self.write({
                        "type": "receiveError",
                        "clientKey": key,
                        "socketOpen": True,
                        "error": "UDP receive failed",
                    })
                break

            remote_address = address[0]
            if family == "ipv6":
                remote_address = "[%s]" % remote_address
            self.write({
                "type": "receive",
                "clientKey": key,
                "address": remote_address,
                "port": address[1],
                "data": base64.b64encode(data).decode("ascii"),
            })

    def send(self, message):
        key = message.get("clientKey")
        request_id = message.get("requestId")
        address = message.get("address")
        port = message.get("port")
        with self.clients_lock:
            client = self.clients.get(key)
        if client is None:
            self.write({
                "type": "sent",
                "clientKey": key,
                "requestId": request_id,
                "ok": False,
                "bytes": 0,
                "socketOpen": False,
                "error": "UDP socket is not bound",
            })
            return

        ipv6 = isinstance(address, str) and address.startswith("[")
        family = "ipv6" if ipv6 else "ipv4"
        if ipv6:
            address = address[1:-1] if address.endswith("]") else address[1:]
        sock = client["sockets"].get(family)

        try:
            if sock is None:
                raise OSError("%s socket is not available" % family)
            if not isinstance(address, str) or not address:
                raise OSError("invalid remote address")
            if not isinstance(port, int) or not 0 < port <= 0xFFFF:
                raise OSError("invalid remote port")
            data = base64.b64decode(message.get("data", ""), validate=True)
            infos = socket.getaddrinfo(
                address, port,
                socket.AF_INET6 if ipv6 else socket.AF_INET,
                socket.SOCK_DGRAM,
            )
            if not infos:
                raise OSError("host not found: %s" % address)
            sent = sock.sendto(data, infos[0][4])
            self.write({
                "type": "sent",
                "clientKey": key,
                "requestId": request_id,
                "ok": True,
                "bytes": sent,
                "address": message.get("address"),
                "port": port,
                "socketOpen": True,
            })
        except Exception as exc:
            self.write({
                "type": "sent",
                "clientKey": key,
                "requestId": request_id,
                "ok": False,
                "bytes": 0,
                "socketOpen": True,
                "error": str(exc),
            })

    def close(self, message, respond=True):
        key = message.get("clientKey")
        with self.clients_lock:
            client = self.clients.pop(key, None)
        if client is not None:
            client["stop"].set()
            for sock in client["sockets"].values():
                try:
                    sock.close()
                except OSError:
                    pass
            for thread in client["threads"]:
                thread.join(timeout=1)
        if respond:
            self.write({"type": "closed", "clientKey": key})


if __name__ == "__main__":
    try:
        UdpBridge().run()
    except KeyboardInterrupt:
        pass
