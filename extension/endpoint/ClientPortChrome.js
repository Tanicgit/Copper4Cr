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
* Implementation of the ClientPort API for modern Chrome.
* The former Chrome App is now hosted in the extension page itself; both sides
* are connected with a MessageChannel that mimics chrome.runtime.Port.
*/
Copper.ClientPort = function(){
};

/* Client and server share one JS context now, so they must use distinct
 * endpoint IDs. Otherwise Copper.Event dispatches server events back to the
 * server callback and they are echoed forever. */
Copper.ClientPort.nextServerId = 2;

Copper.ClientPort.connect = function(clientId, finalDisconnectHandler, callback){
	let serverId = Copper.ClientPort.nextServerId++;
	let channel = new MessageChannel();
	let clientPort = new Copper.Port(Copper.ClientPort.createPortAdapter(channel.port1), clientId);
	let serverPort = new Copper.Port(Copper.ClientPort.createPortAdapter(channel.port2), serverId);

	clientPort.registerDisconnectCallback(finalDisconnectHandler);
	new Copper.ServerEndpoint(serverPort, serverId);
	Copper.Log.logFine("Local CoAP endpoint created (client " + clientId + ", server " + serverId + ")");

	callback(clientPort);
};

Copper.ClientPort.createPortAdapter = function(messagePort){
	let messageListeners = [];
	let disconnectListeners = [];

	messagePort.onmessage = function(event){
		for (let i = 0; i < messageListeners.length; i++){
			messageListeners[i](event.data);
		}
	};

	return {
		onMessage: {
			addListener: function(callback){ messageListeners.push(callback); }
		},
		onDisconnect: {
			addListener: function(callback){ disconnectListeners.push(callback); }
		},
		postMessage: function(message){ messagePort.postMessage(message); },
		disconnect: function(){
			for (let i = 0; i < disconnectListeners.length; i++){
				disconnectListeners[i]();
			}
		}
	};
};