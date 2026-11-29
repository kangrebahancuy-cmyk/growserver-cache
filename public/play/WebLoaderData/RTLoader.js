//Every Proton .html file includes this file, it handles things like uploading and download, easier than changing all the 
//html files each time I want to make a change
var gameVersion = "1.53"; // UPDATE this in CMakeLists.txt too!


// This script is inserted after page load. document.write can replace the page here.
var uploader = document.getElementById('uploader');
if (!uploader) {
	uploader = document.createElement('input');
	uploader.type = 'file';
	uploader.style.display = 'none';
	uploader.id = 'uploader';
	uploader.onchange = previewFile;
	document.body.appendChild(uploader);
}

//Filesaver stuff
 	/*! @source http://purl.eligrey.com/github/FileSaver.js/blob/master/FileSaver.js */
var saveAs=saveAs||function(e){"use strict";if("undefined"==typeof navigator||!/MSIE [1-9]\./.test(navigator.userAgent)){var t=e.document,n=function(){return e.URL||e.webkitURL||e},o=t.createElementNS("http://www.w3.org/1999/xhtml","a"),r="download"in o,i=function(e){var t=new MouseEvent("click");e.dispatchEvent(t)},a=/Version\/[\d\.]+.*Safari/.test(navigator.userAgent),c=e.webkitRequestFileSystem,d=e.requestFileSystem||c||e.mozRequestFileSystem,u=function(t){(e.setImmediate||e.setTimeout)(function(){throw t},0)},s="application/octet-stream",f=0,l=4e4,v=function(e){var t=function(){"string"==typeof e?n().revokeObjectURL(e):e.remove()};setTimeout(t,l)},p=function(e,t,n){t=[].concat(t);for(var o=t.length;o--;){var r=e["on"+t[o]];if("function"==typeof r)try{r.call(e,n||e)}catch(i){u(i)}}},w=function(e){return/^\s*(?:text\/\S*|application\/xml|\S*\/\S*\+xml)\s*;.*charset\s*=\s*utf-8/i.test(e.type)?new Blob(["\uFEFF",e],{type:e.type}):e},y=function(t,u,l){l||(t=w(t));var y,m,S,h=this,R=t.type,O=!1,g=function(){p(h,"writestart progress write writeend".split(" "))},b=function(){if(m&&a&&"undefined"!=typeof FileReader){var o=new FileReader;return o.onloadend=function(){var e=o.result;m.location.href="data:attachment/file"+e.slice(e.search(/[,;]/)),h.readyState=h.DONE,g()},o.readAsDataURL(t),void(h.readyState=h.INIT)}if((O||!y)&&(y=n().createObjectURL(t)),m)m.location.href=y;else{var r=e.open(y,"_blank");void 0===r&&a&&(e.location.href=y)}h.readyState=h.DONE,g(),v(y)},E=function(e){return function(){return h.readyState!==h.DONE?e.apply(this,arguments):void 0}},N={create:!0,exclusive:!1};return h.readyState=h.INIT,u||(u="download"),r?(y=n().createObjectURL(t),void setTimeout(function(){o.href=y,o.download=u,i(o),g(),v(y),h.readyState=h.DONE})):(e.chrome&&R&&R!==s&&(S=t.slice||t.webkitSlice,t=S.call(t,0,t.size,s),O=!0),c&&"download"!==u&&(u+=".download"),(R===s||c)&&(m=e),d?(f+=t.size,void d(e.TEMPORARY,f,E(function(e){e.root.getDirectory("saved",N,E(function(e){var n=function(){e.getFile(u,N,E(function(e){e.createWriter(E(function(n){n.onwriteend=function(t){m.location.href=e.toURL(),h.readyState=h.DONE,p(h,"writeend",t),v(e)},n.onerror=function(){var e=n.error;e.code!==e.ABORT_ERR&&b()},"writestart progress write abort".split(" ").forEach(function(e){n["on"+e]=h["on"+e]}),n.write(t),h.abort=function(){n.abort(),h.readyState=h.DONE},h.readyState=h.WRITING}),b)}),b)};e.getFile(u,{create:!1},E(function(e){e.remove(),n()}),E(function(e){e.code===e.NOT_FOUND_ERR?n():b()}))}),b)}),b)):void b())},m=y.prototype,S=function(e,t,n){return new y(e,t,n)};return"undefined"!=typeof navigator&&navigator.msSaveOrOpenBlob?function(e,t,n){return n||(e=w(e)),navigator.msSaveOrOpenBlob(e,t||"download")}:(m.abort=function(){var e=this;e.readyState=e.DONE,p(e,"abort")},m.readyState=m.INIT=0,m.WRITING=1,m.DONE=2,m.error=m.onwritestart=m.onprogress=m.onwrite=m.onabort=m.onerror=m.onwriteend=null,S)}}("undefined"!=typeof self&&self||"undefined"!=typeof window&&window||this.content);"undefined"!=typeof module&&module.exports?module.exports.saveAs=saveAs:"undefined"!=typeof define&&null!==define&&null!==define.amd&&define([],function(){return saveAs});


//File handling stuff

function previewFile() {
    var file = document.querySelector('input[type=file]').files[0];
    var reader = new FileReader();

    reader.addEventListener("load", function() {
        //    preview.src = reader.result;
        //alert('Got file');
    }, false);

    reader.onloadend = (e) => {

        var fileName = document.querySelector('input[type=file]').files[0].name;

        //let base64String = reader.result.split(',').pop();
        console.log('Got uploaded file ' + fileName + ', processing it');

        // Create a pointer using the 'Glue' method and the String value

        var data = new Uint8Array(reader.result);

        var outFileName = "proton_temp.tmp"; //we use a temp file because we don't actually want to overwrite something we need


        try {
            Module['FS_unlink']('/' + outFileName);
        } catch (err) {
            console.log('FS_unlink: ' + err);
        }

        Module['FS_createDataFile']('/', outFileName, data, true, true, true);
        document.querySelector('input[type=file]').value = '';

        //var ptr = allocate(intArrayFromString(outFileName), 'i8', ALLOC_NORMAL); //not needed I guess
        //void_systemMessage = Module.cwrap('PROTON_SystemMessage', null, ['number', 'number', 'string'])
        //void_systemMessage(53,0, outFileName);

        void_guiMessage = Module.cwrap('PROTON_GUIMessage', null, ['number', 'number', 'string'])
        void_guiMessage(53, 0, fileName);
        //53 is MESSAGE_TYPE_HTML5_GOT_UPLOAD
    };

    if (file) {
        reader.readAsArrayBuffer(file);
    }
}

//stuff for file saving
function saveFileFromMemoryFSToDisk(memoryFSname, localFSname) // This can be called by C++ code
{
    var data = FS.readFile(memoryFSname);
    var blob;
    var isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    if (isSafari) {
        blob = new Blob([data.buffer], {
            type: "application/octet-stream"
        });
    } else {
        blob = new Blob([data.buffer], {
            type: "application/octet-binary"
        });
    }
    saveAs(blob, localFSname);
}


var textNum = 0;

//Uncomment below to disable webassembly loading
//UnityLoader.SystemInfo.hasWasm = false;


var Module = {
	/* growserver web bridge: websocket url override (window.GROWSERVER_CLIENT_CONFIG di halaman play) */
	websocket: (window.GROWSERVER_CLIENT_CONFIG && window.GROWSERVER_CLIENT_CONFIG.websocketUrl) ? { url: window.GROWSERVER_CLIENT_CONFIG.websocketUrl } : undefined,
	downloadDataPackage: DownloadGameData,
    setStatus: function(text) {
		if (GameStartup.Ready || GameStartup.Failed || !text)
			return;

		var loader = document.getElementById('loader');
		var progress = loader.querySelector('.progress');
		var match = text.match(/\((\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\)/);
		var message = text;
		if (match && /^Downloading data/.test(text))
			message = 'Downloading data... (' + (Number(match[1]) / 1048576).toFixed(1) + ' MiB / ' + (Number(match[2]) / 1048576).toFixed(1) + ' MiB)';
		GameStartup.SetStage(message);

		if (match && Number(match[2]) > 0) {
			progress.style.display = 'block';
			progress.querySelector('.full').style.transform = 'scaleX(' + Math.min(1, Number(match[1]) / Number(match[2])) + ')';
			loader.querySelector('.spinner').style.display = 'none';
		}
		else {
			progress.style.display = 'none';
			loader.querySelector('.spinner').style.display = '';
		}
    },
    print: function(text) {
        console.log('>> ' + text)
    },
    printErr: function(text) {
        console.log(appName + ' ERROR: ' + text)
    },

	onAbort: function(reason) {
		GameStartup.Fail(reason, true);
	},
	onRuntimeInitialized: StartGameRuntime,
    canvas: (function() {
        var canvas = document.getElementById('canvas');
        return canvas;
    })()
};

var WebGLCallDiagnostics = {
	Enabled: /(?:\?|&)perf_gl=1(?:&|$)/.test(window.location.search),
	Methods: ['drawElements', 'drawArrays', 'bufferData', 'bufferSubData', 'texImage2D',
		'texSubImage2D', 'bindTexture', 'bindBuffer', 'useProgram', 'vertexAttribPointer',
		'enableVertexAttribArray', 'disableVertexAttribArray', 'uniformMatrix4fv',
		'uniform1i', 'uniform1f', 'blendFunc', 'blendFuncSeparate', 'getParameter',
		'getError', 'readPixels', 'flush', 'finish'],
	Counts: Object.create(null),
	Times: Object.create(null),
	Installed: 0,
	Attach: function(gl) {
		if (!this.Enabled || this.Context === gl)
			return;
		this.Context = gl;
		var self = this;
		this.Methods.forEach(function(name) {
			var original = gl[name];
			if (typeof original !== 'function')
				return;
			var wrapped = function() {
				var start = performance.now();
				try {
					return original.apply(gl, arguments);
				}
				finally {
					self.Counts[name] = (self.Counts[name] || 0) + 1;
					self.Times[name] = (self.Times[name] || 0) + performance.now() - start;
				}
			};
			try {
				gl[name] = wrapped;
				if (gl[name] === wrapped)
					self.Installed++;
			}
			catch (error) { /* This WebGL method cannot be wrapped on this browser. */ }
		});
	},
	Snapshot: function(frames) {
		if (!this.Enabled)
			return '';
		var counts = this.Counts, times = this.Times;
		this.Counts = Object.create(null);
		this.Times = Object.create(null);
		var calls = 0, total = 0;
		var ranked = Object.keys(counts).map(function(name) {
			calls += counts[name];
			total += times[name];
			return { name: name, count: counts[name], time: times[name] };
		});
		ranked.sort(function(a, b) { return b.time - a.time; });
		var lines = ['\nGL trace: ' + this.Installed + ' methods; ' +
			(calls / frames).toFixed(0) + ' calls/frame; ' + (total / frames).toFixed(1) + ' ms/frame'];
		ranked.slice(0, 5).forEach(function(entry) {
			lines.push('\n ' + entry.name + ': ' + (entry.count / frames).toFixed(0) +
				'/frame, ' + (entry.time / frames).toFixed(1) + ' ms/frame');
		});
		return lines.join('');
	}
};
Module['profileWebGLCalls'] = function(context) { WebGLCallDiagnostics.Attach(context); };

var PerformanceDiagnostics = {
	Enabled: /(?:\?|&)perf_diag=1(?:&|$)/.test(window.location.search),
	CompareEnabled: /(?:\?|&)perf_compare=1(?:&|$)/.test(window.location.search),
	CompareRun: null,
	CompareResult: '',
	Stages: '',
	CompareDrawing: function() {
		var run = this.CompareRun;
		if (!run)
			return false;

		if (document.hidden) {
			this.CompareRun = null;
			this.CompareResult = 'Draw comparison interrupted. Run it in the foreground.';
			return false;
		}

		var elapsed = performance.now() - run.start;
		if (elapsed >= 8000) {
			this.CompareRun = null;
			this.CompareResult = 'Draw on / off: ' + (run.normal / 3).toFixed(1) + ' / ' + (run.skipped / 3).toFixed(1) + ' FPS';
			return false;
		}

		if (elapsed < 4000) {
			if (elapsed >= 1000)
				++run.normal;
			return false;
		}

		if (elapsed >= 5000)
			++run.skipped;
		return true;
	},
	Report: function(updateMS, renderMS, frames, elapsedMS, callbackMS, callbacks, fpsLimit) {
		if (!this.Enabled)
			return;
		if (!this.Element) {
			var panel = document.createElement('div');
			panel.style.cssText = 'position:fixed;z-index:100001;top:8px;left:8px;background:rgba(0,0,0,.9);padding:8px;font:13px monospace;white-space:pre;pointer-events:none';
			this.Element = document.createElement('div');
			this.Element.style.setProperty('color', 'white', 'important');
			panel.appendChild(this.Element);
			if (Module['drawComparisonSupported']) {
				var button = document.createElement('button');
				var diagnostics = this;
				button.type = 'button';
				button.textContent = 'Compare drawing on/off';
				button.style.pointerEvents = 'auto';
				button.onclick = function() {
					if (!diagnostics.CompareRun) {
						diagnostics.CompareRun = { start: performance.now(), normal: 0, skipped: 0 };
						diagnostics.CompareResult = 'Measuring drawing on/off for 8 seconds...';
					}
				};
				panel.appendChild(button);
			}
			document.body.appendChild(panel);
		}
		var cadence = '';
		if (callbacks > 0) {
			cadence = '\nCallbacks/sec: ' + (callbacks * 1000 / elapsedMS).toFixed(1) + ', skipped: ' + (callbacks - frames) + '/' + callbacks +
				'\nIn callback / between callbacks: ' + (callbackMS / callbacks).toFixed(1) + ' / ' +
				(Math.max(0, elapsedMS - callbackMS) / callbacks).toFixed(1) + ' ms' +
				'\nFPS limit: ' + (fpsLimit || 'off');
		}
		var graphics = Module.graphicsInfo;
		this.Element.textContent = 'FPS: ' + (frames * 1000 / elapsedMS).toFixed(1) + cadence +
			'\nUpdate wall: ' + updateMS.toFixed(2) + ' ms' +
			'\nRender wall: ' + renderMS.toFixed(2) + ' ms' +
			'\nCanvas: ' + Module.canvas.width + 'x' + Module.canvas.height +
			'\nRender scale: ' + (Module.diagnosticRenderScale || 1) +
			'\nWebGL: ' + (graphics ? graphics.renderer : 'unknown') +
			(graphics ? (graphics.compatibilityFallback ? ' (compatibility retry)' : ' (initial request accepted)') : '') +
			'\nData cache: ' + (Module.dataCacheState || 'standard') +
			'\nExtensions: ' + (Module.ios15ExtensionsProbe ? 'all' : Module.ios15SelectiveExtensions ? 'VAO only (' + (Module.ios15VAOEnabled ? 'ready' : 'unavailable') + ')' : 'off or platform default') +
			(this.CompareResult ? '\n' + this.CompareResult : '') + this.Stages + WebGLCallDiagnostics.Snapshot(frames);
	}
};
Module['performanceDiagnostics'] = PerformanceDiagnostics.Enabled;
if (PerformanceDiagnostics.Enabled && PerformanceDiagnostics.CompareEnabled)
	Module['compareDrawing'] = function() { return PerformanceDiagnostics.CompareDrawing() ? 1 : 0; };
Module['reportFrameTiming'] = function(updateMS, renderMS, frames, elapsedMS, callbackMS, callbacks, fpsLimit) {
	PerformanceDiagnostics.Report(updateMS, renderMS, frames, elapsedMS, callbackMS, callbacks, fpsLimit);
};
Module['reportRenderStages'] = function(preMS, baseMS, postMS) {
	PerformanceDiagnostics.Stages = '\nDraw pre/base/post: ' + preMS.toFixed(1) + '/' +
		baseMS.toFixed(1) + '/' + postMS.toFixed(1) + ' ms';
};
// Opt-in startup diagnostics for devices that fail before the first frame.
// Open the game with ?gl_diag=1 and copy the report shown on a failure.
var GraphicsDiagnostics = {
	Enabled: /(?:\?|&)gl_diag=1(?:&|$)/.test(window.location.search),
	Events: [],
	FirstLoss: '',
	TracedContext: null,
	Mark: function(stage) {
		if (!this.Enabled)
			return;
		var memory = Module.wasmMemory && Module.wasmMemory.buffer ?
			Math.round(Module.wasmMemory.buffer.byteLength / 1048576) + ' MiB WASM' : 'no WASM memory';
		this.Add(stage + ': ' + memory);
	},
	Probe: function(stage, context) {
		if (!this.Enabled)
			return;
		var gl = context || Module.ctx;
		if (!gl) {
			this.Add(stage + ': no WebGL context');
			return;
		}
		try {
			var lost = gl.isContextLost();
			var before = gl.getError();
			var shader = gl.createShader(gl.VERTEX_SHADER);
			var valid = shader ? gl.isShader(shader) : false;
			var after = gl.getError();
			if (shader)
				gl.deleteShader(shader);
			this.Add(stage + ': lost=' + lost + ', shader=' + (shader ? (valid ? 'valid' : 'invalid') : 'null') +
				', error=' + before.toString(16) + '/' + after.toString(16) +
				', buffer=' + gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight +
				', canvas=' + Module.canvas.width + 'x' + Module.canvas.height);
		}
		catch (error) {
			this.Add(stage + ': probe threw ' + error);
		}
	},
	Add: function(message) {
		this.Events.push(message);
		console.info('[GL diagnostic] ' + message);
	},
	TraceShaderSetup: function(context) {
		var gl = context || Module.ctx;
		if (!this.Enabled || !gl || this.TracedContext === gl)
			return;
		this.TracedContext = gl;
		var self = this;
		var methods = ['getShaderPrecisionFormat', 'createShader', 'shaderSource', 'compileShader',
			'getShaderParameter', 'isShader', 'createProgram', 'attachShader', 'linkProgram'];
		methods.forEach(function(name) {
			var original = gl[name];
			var wrapped = function() {
				var result;
				try {
					result = original.apply(gl, arguments);
				}
				catch (error) {
					self.Add(name + ' threw ' + error + ', lost=' + gl.isContextLost());
					throw error;
				}
				var lost = gl.isContextLost();
				var detail = name === 'createShader' || name === 'createProgram' ?
					(result ? 'object' : 'null') : name === 'getShaderParameter' || name === 'isShader' ?
					String(result) : '';
				var line = name + (detail ? '=' + detail : '') + ', lost=' + lost;
				if (lost && !self.FirstLoss)
					self.FirstLoss = self.Events.slice(-5).concat(line).join('\n');
				self.Add(line);
				return result;
			};
			try {
				gl[name] = wrapped;
				if (gl[name] !== wrapped)
					self.Add(name + ' could not be traced');
			}
			catch (error) {
				self.Add(name + ' could not be traced: ' + error);
			}
		});
	},
	Report: function() {
		var recent = this.Events.slice(-6).join('\n');
		var setup = this.Events.filter(function(line) {
			return /^(WebGL context created|Before native shader setup|Initial setup|Restoration)/.test(line);
		}).slice(-4).join('\n');
		return (setup ? 'Setup:\n' + setup + '\n' : '') +
			(this.FirstLoss ? 'First context loss:\n' + this.FirstLoss + '\n' : '') +
			'Latest:\n' + recent;
	}
};
Module.glProbeAtStage = function(stage, context) { GraphicsDiagnostics.Probe(stage, context); };
Module.glTraceShaderSetup = function(context) { GraphicsDiagnostics.TraceShaderSetup(context); };
Module.glCompareContexts = function(stage, context) {
	if (!GraphicsDiagnostics.Enabled)
		return;
	GraphicsDiagnostics.Add(stage + ': native context exists=' + !!context + ', matches Module.ctx=' + (context === Module.ctx));
	if (context)
		GraphicsDiagnostics.Probe(stage + ' native context', context);
};

if (GraphicsDiagnostics.Enabled) {
	Module.canvas.addEventListener('webglcontextlost', function() {
		GraphicsDiagnostics.Add('webglcontextlost event');
	});
	Module.canvas.addEventListener('webglcontextrestored', function() {
		GraphicsDiagnostics.Add('webglcontextrestored event');
	});
}

var GameRuntimeStarted = false;
function StartGameRuntime()
{
	if (GameRuntimeStarted || GameStartup.Failed)
		return;

	GameRuntimeStarted = true;
	GameStartup.SetStage('Starting game...');
	try {
		Module.ccall('mainf', null, null);
	}
	catch (error) {
		if (!GameStartup.IsExpectedExit(error)) {
			GameStartup.Fail(error);
			return;
		}
	}

	// The browser loop starts asynchronously. Keep errors visible until the
	// native client confirms its first completed draw, after persistence/init.
	// Older WASM builds do not have the first-frame callback yet.
	if (!Module.reportsFirstGameFrame)
		GameStartup.Finish();
}

var start_function = StartGameRuntime;

// The standard preload cache clones 64 MiB slices of the entire package into
// IndexedDB. Older iOS keeps a single package buffer and stores small slices.
var LegacyDataCache = {
	chunkSize: 4 * 1048576,
	name: 'CGT_DATA_PACKAGE',

	async Identity(packageName, packageSize)
	{
		var script = await fetch(appName + '-' + gameVersion + '.js');
		if (!script.ok)
			return null;
		var match = (await script.text()).match(/package_uuid:"(sha256-[0-9a-f]+)"/);
		if (!match)
			return null;
		return { key: new URL(packageName, location.href).href, uuid: match[1], size: packageSize };
	},

	Open()
	{
		return new Promise(function(resolve, reject) {
			var request = indexedDB.open(LegacyDataCache.name, 1);
			var timedOut = false;
			var timer = setTimeout(function() {
				timedOut = true;
				reject(new Error('Data cache open timed out'));
			}, 10000);
			request.onupgradeneeded = function() {
				request.result.createObjectStore('chunks');
				request.result.createObjectStore('metadata');
			};
			request.onsuccess = function() {
				clearTimeout(timer);
				if (timedOut) request.result.close();
				else resolve(request.result);
			};
			request.onerror = function() { clearTimeout(timer); reject(request.error); };
			request.onblocked = function() {
				clearTimeout(timer);
				timedOut = true;
				reject(new Error('Data cache is blocked'));
			};
		});
	},

	Read(db, storeName, key)
	{
		return new Promise(function(resolve, reject) {
			var transaction = db.transaction(storeName, 'readonly');
			var request = transaction.objectStore(storeName).get(key);
			var timer = setTimeout(function() {
				try { transaction.abort(); } catch (ignored) {}
				reject(new Error('Data cache read timed out'));
			}, 15000);
			request.onsuccess = function() { clearTimeout(timer); resolve(request.result); };
			request.onerror = function() { clearTimeout(timer); reject(request.error); };
		});
	},

	Write(db, storeName, key, value)
	{
		return new Promise(function(resolve, reject) {
			var transaction = db.transaction(storeName, 'readwrite');
			var store = transaction.objectStore(storeName);
			if (value === null)
				store.delete(key);
			else
				store.put(value, key);
			var timer = setTimeout(function() {
				try { transaction.abort(); } catch (ignored) {}
				reject(new Error('Data cache write timed out'));
			}, 15000);
			transaction.oncomplete = function() { clearTimeout(timer); resolve(); };
			transaction.onerror = function() { clearTimeout(timer); reject(transaction.error); };
			transaction.onabort = function() { clearTimeout(timer); reject(transaction.error); };
		});
	},

	async Load(db, identity, destination)
	{
		var metadata = await this.Read(db, 'metadata', identity.key);
		var count = Math.ceil(identity.size / this.chunkSize);
		if (!metadata || metadata.uuid !== identity.uuid || metadata.size !== identity.size || metadata.count !== count)
			return false;

		Module.setStatus('Loading cached game data...');
		for (var index = 0; index < count; ++index)
		{
			var chunk = await this.Read(db, 'chunks', identity.key + '/' + index);
			var expected = Math.min(this.chunkSize, identity.size - index * this.chunkSize);
			if (!chunk || chunk.byteLength !== expected)
				return false;
			destination.set(new Uint8Array(chunk), index * this.chunkSize);
		}
		return true;
	},

	async Save(db, identity, data)
	{
		var count = Math.ceil(identity.size / this.chunkSize);
		await this.Write(db, 'metadata', identity.key, null);
		Module.setStatus('Saving game data for future visits...');
		for (var index = 0; index < count; ++index)
		{
			var start = index * this.chunkSize;
			var chunk = data.buffer.slice(start, Math.min(start + this.chunkSize, identity.size));
			await this.Write(db, 'chunks', identity.key + '/' + index, chunk);
		}
		await this.Write(db, 'metadata', identity.key, {
			uuid: identity.uuid,
			size: identity.size,
			count: count
		});
	}
};

async function DownloadGameData(packageName, packageSize)
{
	// The packager supplies the decoded byte count. HTTP Content-Length may
	// instead describe gzip/Brotli bytes, so it cannot size this buffer.
	if (!Number.isSafeInteger(packageSize) || packageSize <= 0)
		throw new Error('Invalid game data size.');
	var cache = null;
	var identity = null;
	var data = null;
	Module['dataCacheState'] = Module.skipPreloadCache ? 'miss' : 'standard';
	if (Module.skipPreloadCache && typeof indexedDB !== 'undefined') {
		try {
			identity = await LegacyDataCache.Identity(packageName, packageSize);
			if (identity) {
				cache = await LegacyDataCache.Open();
				data = new Uint8Array(packageSize);
				if (await LegacyDataCache.Load(cache, identity, data)) {
					cache.close();
					Module['dataCacheState'] = 'hit';
					Module.preloadResults['ReGrowtopia-' + gameVersion + '.data'].fromCache = true;
					return data.buffer;
				}
			}
		}
		catch (error) {
			console.warn('Cached game data unavailable:', error);
			Module['dataCacheState'] = 'unavailable';
			if (cache) cache.close();
			cache = null;
		}
	}
	if (Module.skipPreloadCache && !cache)
		Module['dataCacheState'] = 'unavailable';
	var response = await fetch(packageName);
	if (!response.ok)
		throw new Error('Unable to download game data: HTTP ' + response.status);
	Module.setStatus('Downloading data... (0/' + packageSize + ')');

	if (!response.body || !response.body.getReader) {
		var buffer = await response.arrayBuffer();
		if (buffer.byteLength !== packageSize)
			throw new Error('Game data download was incomplete or has the wrong version.');
		if (data) {
			data.set(new Uint8Array(buffer));
			buffer = data.buffer;
		}
		if (cache && identity) {
			try {
				await LegacyDataCache.Save(cache, identity, new Uint8Array(buffer));
				Module['dataCacheState'] = 'saved';
			}
			catch (error) {
				console.warn('Unable to cache game data:', error);
				Module['dataCacheState'] = 'write failed';
			}
			cache.close();
		}
		Module.setStatus('Preparing downloaded data...');
		GraphicsDiagnostics.Mark('Data package downloaded (' + (packageSize / 1048576).toFixed(1) + ' MiB)');
		return buffer;
	}

	var reader = response.body.getReader();
	try {
		// Keep one destination buffer, rather than retain all network chunks
		// and allocate a second complete copy when the download finishes.
		if (!data) data = new Uint8Array(packageSize);
		var loaded = 0;
		while (true) {
			var chunk = await reader.read();
			if (chunk.done)
				break;
			if (chunk.value.byteLength > packageSize - loaded)
				throw new Error('Game data size does not match this client version.');
			data.set(chunk.value, loaded);
			loaded += chunk.value.byteLength;
			Module.setStatus('Downloading data... (' + loaded + '/' + packageSize + ')');
		}
		if (loaded !== packageSize)
			throw new Error('Game data download was incomplete.');
		if (cache && identity) {
			try {
				await LegacyDataCache.Save(cache, identity, data);
				Module['dataCacheState'] = 'saved';
			}
			catch (error) {
				console.warn('Unable to cache game data:', error);
				Module['dataCacheState'] = 'write failed';
			}
			cache.close();
		}
		Module.setStatus('Preparing downloaded data...');
		GraphicsDiagnostics.Mark('Data package downloaded (' + (packageSize / 1048576).toFixed(1) + ' MiB)');
		return data.buffer;
	}
	catch (error) {
		try { await reader.cancel(); } catch (ignored) {}
		throw error;
	}
	finally {
		reader.releaseLock();
	}
}

function ConfigureGameMemory()
{
	var isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	var version = navigator.userAgent.match(/OS (\d+)[_\.]/) || navigator.userAgent.match(/Version\/(\d+)/);
	if (!isIOS || !version || Number(version[1]) >= 18)
		return true;

	// Use the smaller chunk cache above instead of Emscripten's 64 MiB slices.
	Module.skipPreloadCache = true;
	Module['legacyIOSCompatibility'] = true;
	var renderScale = Number(new URLSearchParams(location.search).get('render_scale'));
	if (Number(version[1]) === 15 && renderScale >= 0.5 && renderScale <= 1)
		Module['diagnosticRenderScale'] = renderScale;

	// Older WebKit can reject a shared memory's default 2 GB maximum even when
	// only 64 MB is initially committed. The imported memory may have a lower
	// maximum than the WASM module; other platforms retain Emscripten's default.
	GameStartup.SetStage('Allocating WebAssembly memory (64 MB initial, 512 MB limit)...');
	try {
		Module.wasmMemory = new WebAssembly.Memory({
			initial: 1024, // 64 MB; must match INITIAL_MEMORY in CMakeLists.txt.
			maximum: 8192, // 512 MB; WASM pages are 64 KB.
			shared: true
		});
	}
	catch (error) {
		GameStartup.Fail(error);
		return false;
	}
	GraphicsDiagnostics.Mark('WebAssembly memory allocated');

	return true;
}

if (ConfigureGameMemory()) {
	GameStartup.SetStage('Preparing WebAssembly and checking cached game data...');
	var script = document.createElement('script');
	script.src = appName + "-" + gameVersion + ".js";
	script.onerror = function() {
		GameStartup.Fail('Could not download ' + script.src);
	};
	document.body.appendChild(script);
}


var textIntervalHandle;
var textTimerIntervalMS = 5000; //how fast the text updates after the initial two

var textCommentArray = [
    "This can really take a while.",
    "Webgl apps like this are still relatively new, they will get faster to initialize in time.",
    "While slow to initialize, this is safer to run and always up to date as compared to a downloadable that you would need to install.",
    "Make sure you're using a 64 bit browser.  Chrome or Firefox are good choices.",
    "Did you know RTsoft has been making weird games since 1989?  It's true, Seth is just that old.",
    "It's looking like you'll be old too before this game starts.",
    "You've gotta be bored out of your gourd by now.  Sorry about the wait.",
    "This doesn't work great on mobile.  Chrome on Android *might* work, if you wait long enough.",
    "It's possible this could take like 5 minutes.  Wait if you want, or go try it on a powerful desktop machine maybe."
];


function UpdateText() {
    if (textCommentArray.length > textNum) {
        //we have more to show
        const loader = document.querySelector("#loader");

        loader.querySelector(".loadingtext").innerHTML = textCommentArray[textNum];

        textNum++;

        if (textNum > 1) {
            //keep rescheduling them after the first two messages
            textIntervalHandle = window.setTimeout(UpdateText, textTimerIntervalMS);
        }
    }
}
