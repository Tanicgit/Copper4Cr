/*******************************************************************************
 * Copyright (c) 2016, Institute for Pervasive Computing, ETH Zurich.
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 * 1. Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the Institute nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE INSTITUTE AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED.  IN NO EVENT SHALL THE INSTITUTE OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
 * OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
 * HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 * LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 * OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
 * SUCH DAMAGE.
 *
 * This file is part of the Copper (Cu) CoAP user-agent.
 ******************************************************************************/

/*
 * UDP implementation for Manifest V3 extensions. Chrome Apps and their
 * chrome.sockets.udp API no longer exist, so raw datagrams are exchanged with
 * a local native messaging host (see native_host/udp_bridge.py).
 */

Copper.UdpClient = function(){
};

Copper.UdpClient.NATIVE_HOST = "com.copper.udpbridge";
Copper.UdpClient.nextClientKey = 0;

Copper.UdpClient.prototype.clientKey = undefined;
Copper.UdpClient.prototype.port = undefined;
Copper.UdpClient.prototype.pendingSend = undefined;
Copper.UdpClient.prototype.nextRequestId = undefined;
Copper.UdpClient.prototype.bindCallback = undefined;

Copper.UdpClient.prototype.bind = function(onBind, onReceive, onReceiveError){
	if (typeof(onBind) !== "function" || typeof(onReceive) !== "function" || typeof(onReceiveError) !== "function"){
		throw new Error("Illegal Arguments");
	}

	this.onReceiveCallback = onReceive;
	this.onReceiveErrorCallback = onReceiveError;
	this.clientKey = ++Copper.UdpClient.nextClientKey;
	this.pendingSend = {};
	this.nextRequestId = 0;
	this.bindCallback = onBind;

	try {
		this.port = chrome.runtime.connectNative(Copper.UdpClient.NATIVE_HOST);
	} catch (exception) {
		onBind(false, 0, exception.message);
		return;
	}

	let thisRef = this;
	this.port.onMessage.addListener(function(msg){ thisRef.onNativeMessage(msg); });
	this.port.onDisconnect.addListener(function(){ thisRef.onNativeDisconnect(); });
	this.port.postMessage({type: "bind", clientKey: this.clientKey});
};

/**
 * Sends a datagram
 * @arg datagram: ArrayBuffer to send
 * @arg onSent(boolean successful, int bytesSent, boolean socketOpen, string errorMsg)
 */
Copper.UdpClient.prototype.send = function(datagram, remoteAddress, remotePort, onSent){
	if (!(datagram instanceof ArrayBuffer) || typeof(remoteAddress) !== "string" || !Number.isInteger(remotePort) || remotePort <= 0x0 || remotePort > 0xFFFF){
		throw new Error("Illegal Arguments");
	}
	if (this.port === undefined){
		throw new Error("UDP socket not bound");
	}

	let requestId = ++this.nextRequestId;
	this.pendingSend[requestId] = onSent;
	this.port.postMessage({
		type: "send",
		clientKey: this.clientKey,
		requestId: requestId,
		address: remoteAddress,
		port: remotePort,
		data: Copper.UdpClient.arrayBufferToBase64(datagram)
	});
};

/* Closes the socket, releases resources */
Copper.UdpClient.prototype.close = function(){
	if (this.port !== undefined){
		try {
			this.port.postMessage({type: "close", clientKey: this.clientKey});
		} catch (exception) {
		}
		try {
			this.port.disconnect();
		} catch (exception) {
		}
		this.port = undefined;
	}
};

Copper.UdpClient.getLastError = function(resultCode){
	return (chrome.runtime.lastError ? chrome.runtime.lastError.message : "UDP bridge error") + " (" + resultCode + ")";
};

Copper.UdpClient.prototype.onNativeMessage = function(msg){
	if (msg === undefined || msg.clientKey !== this.clientKey){
		return;
	}
	switch (msg.type){
		case "bound":
			if (this.bindCallback !== undefined){
				let callback = this.bindCallback;
				this.bindCallback = undefined;
				callback(msg.ok === true, msg.port || 0, msg.error);
			}
			break;
		case "receive":
			Copper.Log.logInfo("Received " + msg.data.length + " bytes from " + msg.address + ":" + msg.port);
			if (this.onReceiveCallback !== undefined){
				this.onReceiveCallback(Copper.UdpClient.base64ToArrayBuffer(msg.data), msg.address, msg.port);
			}
			break;
		case "receiveError":
			if (this.onReceiveErrorCallback !== undefined){
				this.onReceiveErrorCallback(msg.socketOpen !== false, msg.error || "UDP receive error");
			}
			break;
		case "sent":
			let callback = this.pendingSend[msg.requestId];
			delete this.pendingSend[msg.requestId];
			if (callback !== undefined){
				if (msg.ok === true){
					Copper.Log.logInfo("Sent " + msg.bytes + " bytes to " + msg.address + ":" + msg.port);
					callback(true, msg.bytes, true, undefined);
				} else {
					Copper.Log.logError("UDP send error: " + msg.error);
					callback(false, 0, msg.socketOpen !== false, msg.error || "UDP send error");
				}
			}
			break;
		default:
			Copper.Log.logWarning("Unknown UDP bridge message: " + msg.type);
	}
};

Copper.UdpClient.prototype.onNativeDisconnect = function(){
	let errorMsg = chrome.runtime.lastError ? chrome.runtime.lastError.message : "UDP helper disconnected";
	this.port = undefined;
	if (this.bindCallback !== undefined){
		let callback = this.bindCallback;
		this.bindCallback = undefined;
		callback(false, 0, errorMsg);
	}
	for (let requestId in this.pendingSend){
		let callback = this.pendingSend[requestId];
		if (callback !== undefined) callback(false, 0, false, errorMsg);
	}
	this.pendingSend = {};
	if (this.onReceiveErrorCallback !== undefined){
		this.onReceiveErrorCallback(false, errorMsg);
	}
};

/* ------ Helpers -------- */

Copper.UdpClient.arrayBufferToBase64 = function(buffer){
	let bytes = new Uint8Array(buffer);
	let binary = "";
	let chunkSize = 0x8000;
	for (let i = 0; i < bytes.length; i += chunkSize){
		binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
	}
	return btoa(binary);
};

Copper.UdpClient.base64ToArrayBuffer = function(base64){
	let binary = atob(base64);
	let bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++){
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes.buffer;
};
