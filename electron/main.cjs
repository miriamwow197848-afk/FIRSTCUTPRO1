const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

// Aceleración GPU máxima para RTX 5090 (32 GB VRAM) y 64 GB RAM DDR5
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('enable-accelerated-video-encode');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('force-gpu-mem-available-mb', '16384');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192');
app.commandLine.appendSwitch(
  'enable-features',
  'PlatformHEVCDecoderSupport,PlatformHEVCEncoderSupport,CanvasOopRasterization',
);

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_PATH = path.resolve(__dirname, '..', 'public', 'first-cut-pro-icon.png');
const CACHE_URL_PREFIX = '__cache__/';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
};

let localServer = null;
let localServerPort = 0;
let cachedFfmpegPath = undefined;
let cachedCapabilities = null;
const activeExportJobs = new Map();

function getRenderCacheDir() {
  const dir = path.join(app.getPath('userData'), 'render-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getExportsDir() {
  const dir = path.join(app.getPath('videos') || app.getPath('temp'), 'First Cut Pro');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveFfmpegBinary() {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;

  const candidates = [];
  if (process.env.FFMPEG_PATH) {
    candidates.push(process.env.FFMPEG_PATH);
  }
  try {
    const staticPath = require('ffmpeg-static');
    if (typeof staticPath === 'string' && staticPath) {
      candidates.push(staticPath.replace('app.asar', 'app.asar.unpacked'));
      candidates.push(staticPath);
    }
  } catch {
    // ffmpeg-static optional
  }

  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  if (process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', exeName),
    );
    candidates.push(path.join(process.resourcesPath, exeName));
  }
  candidates.push(path.resolve(__dirname, '..', 'node_modules', 'ffmpeg-static', exeName));

  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
        cachedFfmpegPath = p;
        return p;
      }
    } catch {
      // keep checking
    }
  }

  // Fallback to PATH
  cachedFfmpegPath = exeName;
  return cachedFfmpegPath;
}

function probeFfmpegCapabilities() {
  if (cachedCapabilities) return Promise.resolve(cachedCapabilities);

  const ffmpegPath = resolveFfmpegBinary();
  const baseCaps = {
    isDesktop: true,
    platform: process.platform,
    arch: process.arch,
    totalMemGB: Math.round(os.totalmem() / (1024 ** 3)),
    cpuCores: os.cpus().length,
    ffmpegAvailable: false,
    ffmpegPath: '',
    encoders: [],
    hasNvenc: { h264: false, hevc: false, av1: false },
    hasProRes: false,
    hasDnxhr: false,
    cacheDir: getRenderCacheDir(),
    exportsDir: getExportsDir(),
  };

  return new Promise((resolve) => {
    execFile(ffmpegPath, ['-hide_banner', '-encoders'], { timeout: 6000 }, (err, stdout) => {
      if (err || !stdout) {
        cachedCapabilities = baseCaps;
        resolve(baseCaps);
        return;
      }

      const found = [];
      const checkNames = [
        'h264_nvenc',
        'hevc_nvenc',
        'av1_nvenc',
        'libx264',
        'libx265',
        'libsvtav1',
        'libvpx-vp9',
        'libvpx',
        'prores_ks',
        'dnxhd',
        'mjpeg',
      ];
      for (const name of checkNames) {
        if (stdout.includes(` ${name} `) || stdout.includes(`\t${name} `)) {
          found.push(name);
        }
      }

      const caps = {
        ...baseCaps,
        ffmpegAvailable: true,
        ffmpegPath,
        encoders: found,
        hasNvenc: {
          h264: found.includes('h264_nvenc'),
          hevc: found.includes('hevc_nvenc'),
          av1: found.includes('av1_nvenc'),
        },
        hasProRes: found.includes('prores_ks'),
        hasDnxhr: found.includes('dnxhd'),
      };
      cachedCapabilities = caps;
      resolve(caps);
    });
  });
}

function serveFileWithRanges(req, res, targetPath) {
  fs.stat(targetPath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const totalSize = stat.size;
    const rangeHeader = req.headers.range;

    if (rangeHeader && typeof rangeHeader === 'string') {
      const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(totalSize - 1, parseInt(m[2], 10)) : totalSize - 1;
        if (start <= end && start < totalSize) {
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': contentType,
            'Cache-Control': 'no-cache',
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          fs.createReadStream(targetPath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, {
      'Content-Length': totalSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(targetPath).pipe(res);
  });
}

function startLocalDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }

      let relPath = 'index.html';
      try {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        relPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
        if (!relPath) relPath = 'index.html';
      } catch {
        relPath = 'index.html';
      }

      if (relPath.startsWith(CACHE_URL_PREFIX)) {
        const cacheDir = getRenderCacheDir();
        const cacheSub = relPath.slice(CACHE_URL_PREFIX.length);
        const cacheTarget = path.resolve(cacheDir, cacheSub);
        if (cacheTarget !== cacheDir && !cacheTarget.startsWith(cacheDir + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        serveFileWithRanges(req, res, cacheTarget);
        return;
      }

      let target = path.resolve(DIST_DIR, relPath);
      if (target !== DIST_DIR && !target.startsWith(DIST_DIR + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.stat(target, (statErr, stat) => {
        if (statErr || !stat.isFile()) {
          target = path.join(DIST_DIR, 'index.html');
        }
        serveFileWithRanges(req, res, target);
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('No se pudo abrir el servidor local de recursos.'));
        return;
      }
      localServer = server;
      localServerPort = addr.port;
      resolve(`http://127.0.0.1:${addr.port}/`);
    });
  });
}

function buildFfmpegCodecArgs(codecId, caps, pixels, hasAudio) {
  const norm = codecId === 'MP4 (H.264)' ? 'H.264 (AVC)' : codecId;
  const highRes = pixels >= 3840 * 2160;
  const maxRate = highRes ? '80M' : pixels >= 1920 * 1080 ? '35M' : '20M';
  const bufSize = highRes ? '120M' : pixels >= 1920 * 1080 ? '60M' : '32M';

  switch (norm) {
    case 'ProRes 422 HQ (.mov)': {
      if (!caps.hasProRes) return null;
      return {
        ext: 'mov',
        usedCodec: 'Apple ProRes 422 HQ',
        hardwareMode: false,
        videoArgs: ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0', '-bits_per_mb', '8000', '-pix_fmt', 'yuv422p10le'],
        audioArgs: hasAudio ? ['-c:a', 'pcm_s24le'] : [],
        containerArgs: ['-movflags', '+faststart'],
      };
    }
    case 'ProRes 4444 (.mov)': {
      if (!caps.hasProRes) return null;
      return {
        ext: 'mov',
        usedCodec: 'Apple ProRes 4444',
        hardwareMode: false,
        videoArgs: ['-c:v', 'prores_ks', '-profile:v', '4', '-vendor', 'apl0', '-pix_fmt', 'yuva444p10le'],
        audioArgs: hasAudio ? ['-c:a', 'pcm_s24le'] : [],
        containerArgs: ['-movflags', '+faststart'],
      };
    }
    case 'DNxHR HQ (.mov)': {
      if (!caps.hasDnxhr) return null;
      return {
        ext: 'mov',
        usedCodec: 'Avid DNxHR HQ',
        hardwareMode: false,
        videoArgs: ['-c:v', 'dnxhd', '-profile:v', 'dnxhr_hq', '-pix_fmt', 'yuv422p'],
        audioArgs: hasAudio ? ['-c:a', 'pcm_s24le'] : [],
        containerArgs: ['-movflags', '+faststart'],
      };
    }
    case 'H.265 10-bit (HEVC)': {
      if (caps.hasNvenc.hevc) {
        return {
          ext: 'mp4',
          usedCodec: 'H.265 10-bit NVENC (RTX GPU)',
          hardwareMode: true,
          videoArgs: [
            '-c:v', 'hevc_nvenc', '-preset', 'p5', '-tune', 'hq',
            '-profile:v', 'main10', '-rc', 'vbr', '-cq', '19', '-b:v', '0',
            '-maxrate', maxRate, '-bufsize', bufSize, '-pix_fmt', 'p010le', '-tag:v', 'hvc1',
          ],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '320k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      if (caps.encoders.includes('libx265')) {
        return {
          ext: 'mp4',
          usedCodec: 'H.265 10-bit (x265)',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libx265', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1'],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '320k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      return null;
    }
    case 'H.265 (HEVC)': {
      if (caps.hasNvenc.hevc) {
        return {
          ext: 'mp4',
          usedCodec: 'H.265 NVENC (RTX GPU)',
          hardwareMode: true,
          videoArgs: [
            '-c:v', 'hevc_nvenc', '-preset', 'p5', '-tune', 'hq',
            '-rc', 'vbr', '-cq', '19', '-b:v', '0',
            '-maxrate', maxRate, '-bufsize', bufSize, '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1',
          ],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '320k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      if (caps.encoders.includes('libx265')) {
        return {
          ext: 'mp4',
          usedCodec: 'H.265 (x265)',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libx265', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1'],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '256k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      return null;
    }
    case 'AV1 NVENC (.mp4)': {
      if (caps.hasNvenc.av1) {
        return {
          ext: 'mp4',
          usedCodec: 'AV1 NVENC (RTX 5090)',
          hardwareMode: true,
          videoArgs: [
            '-c:v', 'av1_nvenc', '-preset', 'p5', '-tune', 'hq',
            '-rc', 'vbr', '-cq', '22', '-b:v', '0',
            '-maxrate', maxRate, '-bufsize', bufSize, '-pix_fmt', 'yuv420p',
          ],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '256k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      if (caps.encoders.includes('libsvtav1')) {
        return {
          ext: 'mp4',
          usedCodec: 'AV1 (SVT-AV1)',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libsvtav1', '-crf', '24', '-preset', '6', '-pix_fmt', 'yuv420p'],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '256k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      return null;
    }
    case 'WebM (AV1)': {
      if (caps.hasNvenc.av1) {
        return {
          ext: 'mp4',
          usedCodec: 'AV1 NVENC (RTX 5090)',
          hardwareMode: true,
          videoArgs: ['-c:v', 'av1_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '22', '-b:v', '0', '-pix_fmt', 'yuv420p'],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '256k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      if (caps.encoders.includes('libsvtav1')) {
        return {
          ext: 'webm',
          usedCodec: 'WebM AV1',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libsvtav1', '-crf', '24', '-preset', '6', '-pix_fmt', 'yuv420p'],
          audioArgs: hasAudio ? ['-c:a', 'libopus', '-b:a', '192k'] : [],
          containerArgs: [],
        };
      }
      return null;
    }
    case 'WebM (VP9)': {
      if (caps.encoders.includes('libvpx-vp9')) {
        return {
          ext: 'webm',
          usedCodec: 'WebM VP9',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libvpx-vp9', '-crf', '22', '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p'],
          audioArgs: hasAudio ? ['-c:a', 'libopus', '-b:a', '192k'] : [],
          containerArgs: [],
        };
      }
      return null;
    }
    case 'H.264 (AVC)':
    default: {
      if (caps.hasNvenc.h264) {
        return {
          ext: 'mp4',
          usedCodec: 'H.264 NVENC (RTX GPU)',
          hardwareMode: true,
          videoArgs: [
            '-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq',
            '-profile:v', 'high', '-rc', 'vbr', '-cq', '18', '-b:v', '0',
            '-maxrate', maxRate, '-bufsize', bufSize, '-pix_fmt', 'yuv420p',
          ],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '320k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      if (caps.encoders.includes('libx264')) {
        return {
          ext: 'mp4',
          usedCodec: 'H.264 (x264)',
          hardwareMode: false,
          videoArgs: ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p'],
          audioArgs: hasAudio ? ['-c:a', 'aac', '-b:a', '256k'] : [],
          containerArgs: ['-movflags', '+faststart'],
        };
      }
      return null;
    }
  }
}

function registerIpcHandlers() {
  ipcMain.handle('fcp:get-capabilities', async () => {
    return probeFfmpegCapabilities();
  });

  ipcMain.handle('fcp:reveal-file', (_ev, filePath) => {
    if (typeof filePath === 'string' && filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('fcp:save-file-as', async (_ev, sourcePath, defaultName) => {
    if (typeof sourcePath !== 'string' || !fs.existsSync(sourcePath)) {
      return { saved: false, path: null };
    }
    const ext = path.extname(sourcePath).replace(/^\./, '') || 'mp4';
    const res = await dialog.showSaveDialog({
      title: 'Guardar vídeo exportado',
      defaultPath: path.join(getExportsDir(), defaultName || path.basename(sourcePath)),
      filters: [{ name: `Archivo .${ext.toUpperCase()}`, extensions: [ext] }],
    });
    if (res.canceled || !res.filePath) return { saved: false, path: null };
    fs.copyFileSync(sourcePath, res.filePath);
    return { saved: true, path: res.filePath };
  });

  ipcMain.handle('fcp:clear-cache', () => {
    const cacheDir = getRenderCacheDir();
    let removed = 0;
    try {
      for (const name of fs.readdirSync(cacheDir)) {
        const target = path.join(cacheDir, name);
        fs.rmSync(target, { recursive: true, force: true });
        removed += 1;
      }
    } catch {
      // ignore
    }
    return { removed };
  });

  ipcMain.handle('fcp:transcode-proxy', async (_ev, inputPath) => {
    const caps = await probeFfmpegCapabilities();
    if (!caps.ffmpegAvailable || !inputPath || typeof inputPath !== 'string' || !fs.existsSync(inputPath)) {
      return { ok: false, error: 'FFmpeg o archivo origen no disponible' };
    }

    const stat = fs.statSync(inputPath);
    const hash = crypto
      .createHash('sha1')
      .update(`${inputPath}|${stat.size}|${stat.mtimeMs}`)
      .digest('hex')
      .slice(0, 16);
    const cacheDir = getRenderCacheDir();
    const outFile = `proxy_${hash}.mp4`;
    const outPath = path.join(cacheDir, outFile);

    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
      const encArgs = caps.hasNvenc.h264
        ? ['-c:v', 'h264_nvenc', '-preset', 'p2', '-rc', 'vbr', '-cq', '15', '-b:v', '0', '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '15', '-bf', '0', '-pix_fmt', 'yuv420p'];

      const args = [
        '-y',
        '-hide_banner',
        '-hwaccel', 'auto',
        '-i', inputPath,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        ...encArgs,
        '-c:a', 'aac',
        '-b:a', '320k',
        '-ar', '48000',
        '-ac', '2',
        '-movflags', '+faststart',
        outPath,
      ];

      await new Promise((resolve, reject) => {
        const proc = spawn(caps.ffmpegPath, args, { windowsHide: true });
        let stderr = '';
        proc.stderr.on('data', (d) => {
          stderr += d.toString();
          if (stderr.length > 4000) stderr = stderr.slice(-4000);
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
          if (code === 0 && fs.existsSync(outPath)) resolve();
          else reject(new Error(stderr || `FFmpeg proxy error (${code})`));
        });
      });
    }

    const proxyUrl = localServerPort
      ? `http://127.0.0.1:${localServerPort}/${CACHE_URL_PREFIX}${outFile}`
      : `file://${outPath}`;
    return { ok: true, proxyPath: outPath, proxyUrl };
  });

  ipcMain.handle('fcp:export-start', async (_ev, opts) => {
    const caps = await probeFfmpegCapabilities();
    if (!caps.ffmpegAvailable) {
      return { ok: false, error: 'FFmpeg no disponible en este sistema' };
    }

    const width = Math.max(2, (Number(opts.width) || 1920) & ~1);
    const height = Math.max(2, (Number(opts.height) || 1080) & ~1);
    const fps = Math.max(1, Number(opts.fps) || 30);
    const hasAudio = Boolean(opts.wavBytes && opts.wavBytes.byteLength > 44);
    const codecSpec = buildFfmpegCodecArgs(String(opts.codecId || 'H.264 (AVC)'), caps, width * height, hasAudio);
    if (!codecSpec) {
      return { ok: false, error: `Códec no disponible en FFmpeg: ${opts.codecId}` };
    }

    const safeName = String(opts.name || 'exportacion')
      .replace(/[<>:"/\\|?*]+/g, '_')
      .trim() || 'exportacion';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const exportsDir = getExportsDir();
    const outPath = path.join(exportsDir, `${safeName}_${stamp}.${codecSpec.ext}`);

    let tempWavPath = null;
    if (hasAudio) {
      tempWavPath = path.join(os.tmpdir(), `fcp_audio_${crypto.randomUUID()}.wav`);
      const wavBuf = Buffer.from(opts.wavBytes.buffer, opts.wavBytes.byteOffset, opts.wavBytes.byteLength);
      fs.writeFileSync(tempWavPath, wavBuf);
    }

    const ffmpegArgs = [
      '-y',
      '-hide_banner',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${width}x${height}`,
      '-r', String(fps),
      '-i', 'pipe:0',
      ...(tempWavPath ? ['-i', tempWavPath] : []),
      ...codecSpec.videoArgs,
      ...codecSpec.audioArgs,
      ...codecSpec.containerArgs,
      '-shortest',
      outPath,
    ];

    const jobId = crypto.randomUUID();
    const proc = spawn(caps.ffmpegPath, ffmpegArgs, { windowsHide: true });
    let stderr = '';
    const donePromise = new Promise((resolve, reject) => {
      proc.stderr.on('data', (d) => {
        stderr += d.toString();
        if (stderr.length > 5000) stderr = stderr.slice(-5000);
      });
      proc.stdin.on('error', () => {
        // Handled on close
      });
      proc.on('error', (err) => reject(err));
      proc.on('close', (code) => {
        if (tempWavPath) {
          try {
            fs.unlinkSync(tempWavPath);
          } catch {
            // ignore
          }
        }
        if (code === 0 && fs.existsSync(outPath)) {
          resolve({ outPath });
        } else {
          reject(new Error(stderr || `FFmpeg finalizó con código ${code}`));
        }
      });
    });

    activeExportJobs.set(jobId, { proc, outPath, tempWavPath, donePromise, cancelled: false });

    return {
      ok: true,
      jobId,
      outPath,
      ext: codecSpec.ext,
      usedCodec: codecSpec.usedCodec,
      hardwareMode: codecSpec.hardwareMode,
    };
  });

  ipcMain.handle('fcp:export-write-frame', async (_ev, jobId, rgbaBytes) => {
    const job = activeExportJobs.get(jobId);
    if (!job || job.cancelled || !job.proc.stdin.writable) {
      return { ok: false };
    }
    const buf = Buffer.from(rgbaBytes.buffer, rgbaBytes.byteOffset, rgbaBytes.byteLength);
    const canContinue = job.proc.stdin.write(buf);
    if (!canContinue) {
      await new Promise((resolve) => {
        const onDone = () => {
          job.proc.stdin.removeListener('drain', onDone);
          job.proc.removeListener('close', onDone);
          resolve();
        };
        job.proc.stdin.once('drain', onDone);
        job.proc.once('close', onDone);
      });
    }
    return { ok: true };
  });

  ipcMain.handle('fcp:export-finish', async (_ev, jobId) => {
    const job = activeExportJobs.get(jobId);
    if (!job) return { ok: false, error: 'Trabajo no encontrado' };
    try {
      if (job.proc.stdin.writable) {
        job.proc.stdin.end();
      }
      const res = await job.donePromise;
      return { ok: true, outPath: res.outPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      activeExportJobs.delete(jobId);
    }
  });

  ipcMain.handle('fcp:export-cancel', (_ev, jobId) => {
    const job = activeExportJobs.get(jobId);
    if (!job) return false;
    job.cancelled = true;
    try {
      job.proc.stdin.destroy();
      job.proc.kill('SIGKILL');
    } catch {
      // ignore
    }
    if (job.tempWavPath) {
      try {
        fs.unlinkSync(job.tempWavPath);
      } catch {
        // ignore
      }
    }
    activeExportJobs.delete(jobId);
    return true;
  });
}

async function createMainWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    title: 'First Cut Pro',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#141418',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const url = await startLocalDistServer();
    await win.loadURL(url);
  }
}

app.whenReady().then(() => {
  registerIpcHandlers();
  void probeFfmpegCapabilities();

  createMainWindow().catch((err) => {
    console.error('Error iniciando First Cut Pro:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  for (const job of activeExportJobs.values()) {
    try {
      job.proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  activeExportJobs.clear();

  if (localServer) {
    try {
      localServer.close();
    } catch {
      // ignore
    }
    localServer = null;
  }
});
