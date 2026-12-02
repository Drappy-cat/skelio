#!/usr/bin/env node
/**
 * SKELIO Hermes compiler wrapper (Windows).
 *
 * Urutan percobaan:
 *   1. hermesc.exe Windows bawaan (bisa gagal DLL init, exit -1073741502).
 *   2. hermesc Linux lewat WSL (path argumen diterjemahkan dengan `wslpath`).
 *   3. Fallback: salin bundle JS apa adanya. Jika SKELIO_REQUIRE_HBC=1, build digagalkan.
 *
 * Keluaran valid diperiksa lewat magic byte Hermes: C6 1F BC 03 C1 03 19 1F.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const args = process.argv.slice(2);
const hermescRoot = path.join(__dirname, '..', 'node_modules', 'hermes-compiler', 'hermesc');
const winExe = path.join(hermescRoot, 'win64-bin', 'hermesc.exe');
const linuxBin = path.join(hermescRoot, 'linux64-bin', 'hermesc');
const HBC_MAGIC = Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f]);
const requireHbc = process.env.SKELIO_REQUIRE_HBC === '1';

const tag = '[SKELIO hermesc]';
const log = msg => console.log(`${tag} ${msg}`);

function outFileFromArgs() {
  const idx = args.findIndex(a => a === '-out');
  return idx >= 0 ? args[idx + 1] : null;
}

function inFileFromArgs() {
  for (let i = args.length - 1; i >= 0; i--) {
    if (!args[i].startsWith('-') && args[i - 1] !== '-out') {
      return args[i];
    }
  }
  return null;
}

function isHermesBytecode(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(8);
    fs.readSync(fd, buf, 0, 8, 0);
    fs.closeSync(fd);
    return buf.equals(HBC_MAGIC);
  } catch {
    return false;
  }
}

function toWslPath(p) {
  const res = spawnSync('wsl', ['wslpath', '-a', p], { encoding: 'utf8' });
  if (res.status !== 0) {
    return null;
  }
  return res.stdout.replace(/\0/g, '').trim();
}

function looksLikePathArg(a, prevArg) {
  if (a.startsWith('-')) {
    return false;
  }
  if (prevArg === '-out' || prevArg === '-output-source-map') {
    return true;
  }
  if (/^[A-Za-z]:[\\/]/.test(a) || a.includes('\\') || a.includes('/')) {
    return true;
  }
  return fs.existsSync(a);
}

function tryWindows() {
  if (!fs.existsSync(winExe)) {
    return false;
  }
  const res = spawnSync(winExe, args, { stdio: 'inherit' });
  if (res.status === 0) {
    log('hermesc.exe Windows berhasil.');
    return true;
  }
  log(`hermesc.exe Windows gagal (exit ${res.status}), mencoba WSL...`);
  return false;
}

function tryWsl() {
  if (!fs.existsSync(linuxBin)) {
    log('hermesc Linux tidak ditemukan di node_modules.');
    return false;
  }
  const wslBin = toWslPath(linuxBin);
  if (!wslBin) {
    log('WSL tidak tersedia (wslpath gagal).');
    return false;
  }
  const converted = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const prev = i > 0 ? args[i - 1] : '';
    if (looksLikePathArg(a, prev)) {
      const absWin = path.resolve(a);
      const w = toWslPath(absWin);
      if (!w) {
        log(`Gagal menerjemahkan path ke WSL: ${absWin}`);
        return false;
      }
      converted.push(w);
    } else {
      converted.push(a);
    }
  }
  const res = spawnSync('wsl', ['-e', wslBin, ...converted], { stdio: 'inherit' });
  if (res.status !== 0) {
    log(`hermesc Linux (WSL) gagal (exit ${res.status}).`);
    return false;
  }
  log('hermesc Linux lewat WSL berhasil.');
  return true;
}

function fallbackCopy() {
  const out = outFileFromArgs();
  const input = inFileFromArgs();
  if (!out || !input || !fs.existsSync(input)) {
    log('Argumen tidak lengkap untuk fallback.');
    return 1;
  }
  if (requireHbc) {
    console.error(`${tag} GAGAL: SKELIO_REQUIRE_HBC=1 tetapi bytecode Hermes tidak bisa dibuat.`);
    return 1;
  }
  fs.copyFileSync(input, out);
  console.warn(`${tag} PERINGATAN: memakai fallback JS teks (BUKAN bytecode). Pasang WSL atau perbaiki hermesc.exe.`);
  return 0;
}

function main() {
  const out = outFileFromArgs();
  if ((tryWindows() || tryWsl()) && (!out || isHermesBytecode(out))) {
    process.exit(0);
  }
  if (out && fs.existsSync(out) && !isHermesBytecode(out)) {
    log('Keluaran bukan bytecode Hermes yang valid, memakai fallback.');
  }
  process.exit(fallbackCopy());
}

main();
