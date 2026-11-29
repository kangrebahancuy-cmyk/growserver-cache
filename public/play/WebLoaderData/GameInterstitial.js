//
//  Creative Growtopia
//  Copyright (C) 2026 iProgramInCpp
//
//  This interstitial script checks if the game is run on a mobile device, and if so, makes the
//  player enter full-screen mode and landscape mode, before the game can run.
//
//  Author: iProgramInCpp, 8 April 2026.
//
var RuntimeDiagnosticEnabled = /(?:^|[?&])runtime_diag=1(?:&|$)/.test(window.location.search);
var RuntimeDiagnosticEvents = [];

function RecordRuntimeDiagnosticEvent(name)
{
	if (!RuntimeDiagnosticEnabled)
		return;

	RuntimeDiagnosticEvents.push(name + ' at ' + new Date().toISOString());
	if (RuntimeDiagnosticEvents.length > 12)
		RuntimeDiagnosticEvents.shift();
}

if (RuntimeDiagnosticEnabled) {
	document.addEventListener('visibilitychange', function() { RecordRuntimeDiagnosticEvent('visibility=' + document.visibilityState); });
	window.addEventListener('pagehide', function() { RecordRuntimeDiagnosticEvent('pagehide'); });
	window.addEventListener('pageshow', function() { RecordRuntimeDiagnosticEvent('pageshow'); });
	var runtimeDiagnosticCanvas = document.getElementById('canvas');
	if (runtimeDiagnosticCanvas) {
		runtimeDiagnosticCanvas.addEventListener('webglcontextlost', function() { RecordRuntimeDiagnosticEvent('webglcontextlost'); });
		runtimeDiagnosticCanvas.addEventListener('webglcontextrestored', function() { RecordRuntimeDiagnosticEvent('webglcontextrestored'); });
	}
	var lastRuntimeDiagnosticMemory = 0;
	window.setInterval(function() {
		var memory = typeof Module !== 'undefined' && Module.wasmMemory;
		var bytes = memory && memory.buffer ? memory.buffer.byteLength : 0;
		if (bytes && bytes !== lastRuntimeDiagnosticMemory) {
			lastRuntimeDiagnosticMemory = bytes;
			RecordRuntimeDiagnosticEvent('wasm memory=' + Math.round(bytes / 1048576) + ' MiB');
		}
	}, 2000);
}

var GameStartup = {
	Started: false,
	Ready: false,
	Failed: false,
	Stage: 'Setting up...',
	SetStage: function(text) {
		if (this.Ready || this.Failed || !text)
			return;

		this.Stage = text;
		var loader = document.getElementById('loader');
		loader.style.display = '';
		loader.querySelector('.loadingtext').textContent = text;
	},
	IsExpectedExit: function(error) {
		// mainf installs Emscripten's live main loop by throwing this sentinel.
		return error === 'unwind';
	},
	Fail: function(error, force) {
		if ((this.Ready && !force) || this.Failed || this.IsExpectedExit(error))
			return;

		this.Failed = true;
		var message = error && error.message ? error.message : String(error);
		if (RuntimeDiagnosticEnabled) {
			var stack = error && error.stack ? String(error.stack).split('\n').slice(0, 16).join('\n') : '(unavailable)';
			message += '\nRuntime diagnostic: ready=' + this.Ready + ', standalone=' + !!navigator.standalone + ', visibility=' + document.visibilityState;
			var memory = typeof Module !== 'undefined' && Module.wasmMemory;
			if (memory && memory.buffer)
				message += ', wasm memory=' + Math.round(memory.buffer.byteLength / 1048576) + ' MiB, shared=' + (typeof SharedArrayBuffer !== 'undefined' && memory.buffer instanceof SharedArrayBuffer);
			message += '\nRecent events: ' + (RuntimeDiagnosticEvents.length ? RuntimeDiagnosticEvents.join('; ') : '(none)');
			message += '\nStack:\n' + stack;
		}
		var loader = document.getElementById('loader');
		loader.style.display = '';
		loader.querySelector('.spinner').style.display = 'none';
		loader.querySelector('.progress').style.display = 'none';

		var text = loader.querySelector('.loadingtext');
		text.style.maxWidth = '90vw';
		text.style.overflowWrap = 'anywhere';
		if (RuntimeDiagnosticEnabled) {
			text.style.whiteSpace = 'pre-wrap';
			text.style.fontSize = '13px';
			text.style.maxHeight = '85vh';
			text.style.overflowY = 'auto';
		}
		if (typeof GraphicsDiagnostics !== 'undefined' && GraphicsDiagnostics.Enabled) {
			message += '\nWebGL diagnostic (copy this):\n' + GraphicsDiagnostics.Report();
			text.style.whiteSpace = 'pre-wrap';
			text.style.fontSize = '13px';
			text.style.maxHeight = '85vh';
			text.style.overflowY = 'auto';
		}
		text.textContent = 'Unable to start during "' + this.Stage + '": ' + message;
		console.error('Game startup failed:', error);
	},
	ShowGraphicsStatus: function(message) {
		if (this.Failed)
			return;
		this.Stage = message;
		var loader = document.getElementById('loader');
		loader.style.display = '';
		loader.querySelector('.progress').style.display = 'none';
		loader.querySelector('.spinner').style.display = '';
		var text = loader.querySelector('.loadingtext');
		if (typeof GraphicsDiagnostics !== 'undefined' && GraphicsDiagnostics.Enabled) {
			message += '\n' + GraphicsDiagnostics.Report();
			text.style.whiteSpace = 'pre-wrap';
			text.style.fontSize = '13px';
			text.style.maxHeight = '85vh';
			text.style.overflowY = 'auto';
		}
		text.textContent = message;
	},
	Finish: function() {
		if (this.Failed)
			return;

		this.Ready = true;
		document.getElementById('loader').style.display = 'none';
		// Keep fatal WASM/OOM reporting after startup; routine errors remain in
		// the console because Fail ignores them once the game is ready.
	}
};

function OnGameStartupError(event)
{
	if (event.error || event.message) {
		var error = event.error || event.message;
		var fatal = (typeof WebAssembly !== 'undefined' && typeof WebAssembly.RuntimeError === 'function' && error instanceof WebAssembly.RuntimeError) || /out of memory/i.test(String(error));
		GameStartup.Fail(error, fatal);
	}
}

function OnGameStartupRejection(event)
{
	OnGameStartupError({error: event.reason});
}

function initInterstitial()
{
	hideEnterFullscreenPopup();
	hideHideAllElement();
	
	if (!isOnMobileDevice()) {
		// forget all of that, just get us into the game.
		launchGame();
		return;
	}
	
	hideLoader();

// below doesn't work, just depend on the game polling for it
	//['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'msfullscreenchange'].forEach(event => {
	//	document.addEventListener('fullscreenchange', checkFullscreenChange());
	//});
}

function evenSupportsFullscreen()
{
	// Safari on iOS doesn't support fullscreen, so check for this.  They'll struggle to
	// keep the game in view because of the address bar sadly.
	return document.documentElement.requestFullscreen !== undefined;
}

function enterFullscreenMode()
{
	document.documentElement.requestFullscreen();
}

function dismissInterstitial()
{
	if (!isInLandscapeMode()) {
		showError("You need to rotate your device to landscape mode to play Creative Growtopia.");
		return;
	}
	
	if (evenSupportsFullscreen()) {
		document.documentElement.requestFullscreen().catch(err => {
			showError("You need to accept entering full-screen mode to play Creative Growtopia.");
		})
		.then(() => {
			launchGame();
		});
	}
	else {
		launchGame();
	}
}

function isOnMobileDevice()
{
	return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isInLandscapeMode()
{
	return window.innerWidth >= window.innerHeight;
}

function launchGame()
{
	if (GameStartup.Started)
		return;

	if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
		showLoader();
		var loader = document.getElementById('loader');
		loader.querySelector('.spinner').style.display = 'none';
		loader.querySelector('.loadingtext').textContent = 'This build needs HTTPS (or localhost) and the server headers Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp.';
		return;
	}

	GameStartup.Started = true;
	window.addEventListener('error', OnGameStartupError);
	window.addEventListener('unhandledrejection', OnGameStartupRejection);
	GameStartup.SetStage('Loading game loader...');

	// This bootstraps the actual game and will let us through.
	var script = document.createElement('script');
	script.src = 'WebLoaderData/RTLoader.js';
	script.onerror = function() {
		GameStartup.Fail('Could not download ' + script.src);
	};
	document.body.appendChild(script);
	
	// TODO: It might be useful later though, what if they leave full-screen or enter portrait mode?
	var interstitial = document.getElementById("interstitial");
	interstitial.parentNode.removeChild(interstitial);
	
	showLoader();
}

function hideLoader()
{
	var loader = document.getElementById("loader");
	loader.style.display = 'none';
}

function showLoader()
{
	var loader = document.getElementById("loader");
	loader.style.display = '';
}

function hideEnterFullscreenPopup()
{
	var popup = document.getElementById('enterFullScreenPopup');
	popup.style.display = 'none';
}

function showEnterFullscreenPopup()
{
	var popup = document.getElementById('enterFullScreenPopup');
	popup.style.display = '';
}

function hideHideAllElement()
{
	var elem = document.getElementById('hideAll');
	elem.parentNode.removeChild(elem);
}

function showError(text)
{
	var errorText = document.getElementById("errortext");
	errorText.innerHTML = text;
}

function isInFullScreen()
{
	if (!evenSupportsFullscreen())
		return true;
	
	return document.fullscreenElement;
}

function checkFullscreenChange()
{
	if (!isInFullScreen() || !isInLandscapeMode()) {
		showEnterFullscreenPopup();
	} else {
		hideEnterFullscreenPopup();
	}
}

// entry point:
initInterstitial();


var Module =
{
};
