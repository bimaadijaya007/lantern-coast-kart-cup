// Lantern Coast Kart Cup — entrypoint penyerahan untuk make.fun.
//
// Game-nya sendiri hidup di folder game/ di sebelah file ini: halaman statis
// (game/index.html plus modul ES di bawahnya) yang bisa dibuka browser desktop
// tanpa jaringan dan tanpa library eksternal. Tugas file ini sempit saja:
// menyalin game/ dan screenshots/ ke folder output, lalu menulis dossier.json
// memakai library vendored make.fun supaya juri bisa membaca ringkasannya.
//
// Di dalam container grader output-nya /output. Di mesin lokal, arahkan ke
// folder lain lewat MAKEFUN_OUTPUT_DIR, contohnya:
//   mkdir -p /tmp/kart-out && MAKEFUN_OUTPUT_DIR=/tmp/kart-out node main.ts
// Untuk main lokal, jalankan `node serve.ts` lalu buka http://localhost:8080.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// Batas-batas dari scorer (reference/gate.json). Hanya text_max_bytes yang
// membentuk isi dossier; sisanya menolak entry yang memang akan ditolak
// scorer: lebih dari 4 screenshot atau satu screenshot di atas 256 KiB,
// lebih dari 993 entri di game/, total file game di atas 48 MiB, atau path
// di bawah game/ yang lebih panjang dari 1000 byte.
const TEXT_MAX_BYTES = 163840;
const SCREENSHOT_MAX_COUNT = 4;
const SCREENSHOT_MAX_BYTES = 262144;
const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648;
const GAME_PATH_MAX = 1000;

const CAPS: DossierCaps = {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: { max: SCREENSHOT_MAX_COUNT, max_bytes: SCREENSHOT_MAX_BYTES },
  game_max_files: GAME_MAX_FILES,
  game_max_bytes: GAME_MAX_BYTES,
  game_path_max_bytes: GAME_PATH_MAX,
};

const sourceDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * Cek cepat sebelum menyalin apa pun, supaya kegagalan yang paling umum
 * (index.html hilang, screenshots belum dibuat) terbaca jelas di log lokal.
 * Ini hanya peringatan: keputusan akhir tetap milik buildDossier, yang
 * menolak dengan laporan lengkap di bawah.
 */
function warnAboutMissingPieces(): void {
  const indexPage = join(sourceDir, 'game', 'index.html');
  if (!existsSync(indexPage)) {
    console.error('peringatan: game/index.html tidak ditemukan di sebelah main.ts');
  } else {
    const indexBytes = lstatSync(indexPage).size;
    console.log(`game/index.html siap: ${indexBytes.toLocaleString('en-US')} byte`);
  }
  const shotsDir = join(sourceDir, 'screenshots');
  if (!existsSync(shotsDir)) {
    console.error('peringatan: folder screenshots/ tidak ditemukan di sebelah main.ts');
  } else {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.'));
    console.log(`screenshots siap: ${shots.length} file (${shots.sort().join(', ')})`);
  }
}

/** Salin game/ dan screenshots/ ke output, lalu tulis dossier.json. */
function main(): void {
  warnAboutMissingPieces();

  mkdirSync(outputDir, { recursive: true });
  cpSync(join(sourceDir, 'game'), join(outputDir, 'game'), { recursive: true });

  // screenshots/ di output selalu dibuat, bahkan bila sumbernya belum ada,
  // supaya buildDossier yang melaporkan kekurangannya, bukan cpSync.
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(join(sourceDir, 'screenshots'))) {
    cpSync(join(sourceDir, 'screenshots'), join(outputDir, 'screenshots'), {
      recursive: true,
    });
  }

  try {
    const dossier = buildDossier(outputDir, CAPS);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    console.log(
      `dossier.json tertulis di ${outputDir} (${Buffer.byteLength(dossier)} byte); ` +
        'game/ dan screenshots/ tersalin.',
    );
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier berhenti pada penolakan pertama; cetak semuanya sekaligus
    // (tiap path beserta batas yang dilampauinya) lalu keluar dengan kode 1.
    // Output run grader tidak sampai ke kita, jadi run lokal inilah tempat
    // membaca laporan ini sebelum submit.
    console.error(refusalReport(outputDir, 'game', CAPS, err));
    process.exitCode = 1;
  }
}

main();

// ---- Laporan penolakan dossier -------------------------------------------
// buildDossier berhenti pada alasan pertama yang ditemuinya. Fungsi-fungsi
// di bawah berjalan menyusuri output yang sama dan mengumpulkan semua alasan
// penolakan, satu baris per alasan, supaya satu run lokal cukup untuk
// memperbaiki semuanya. Hanya daftar direktori dan 8 byte pertama tiap
// screenshot yang dibaca.

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const problems: string[] = [];
  const fmt = (value: number): string => value.toLocaleString('en-US');
  const capValue = (key: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${key}`];
  const listDir = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // Pohon game/: tiap file, direktori, dan link adalah satu entri, dan
  // ukuran file-file-nya dijumlahkan, sama seperti cara buildDossier menghitung.
  const treeDir = join(dir, root);
  const maxEntries = capValue('max_files') ?? Infinity;
  const maxTreeBytes = capValue('max_bytes') ?? Infinity;
  const maxPathBytes = capValue('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDirectory(treeDir)) {
    problems.push(
      `dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`,
    );
  } else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // Jumlah entri di bawah tiap folder tingkat atas, untuk menunjuk sumber
    // kelebihan hitungan bila totalnya melewati batas.
    const perTopFolder = new Map<string, number>();
    let entries = 0;
    const stack: string[] = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const shown = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of listDir(rel === '' ? treeDir : join(treeDir, rel), shown)) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) {
          longPaths.push(
            `dossier cap: ${root}/${path} is a path of ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`,
          );
        }
        entries++;
        const stat = lstatSync(join(treeDir, path));
        if (stat.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (stat.isFile()) {
          files.push({ path, bytes: stat.size });
        } else {
          problems.push(
            `dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`,
          );
        }
        if (rel !== '') {
          const top = path.split('/')[0]!;
          perTopFolder.set(top, (perTopFolder.get(top) ?? 0) + 1);
        }
      }
    }

    problems.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) {
      problems.push(
        `dossier cap: ... and ${fmt(longPaths.length - 5)} more paths under ${root}/ over ${fmt(maxPathBytes)} bytes`,
      );
    }
    if (entries > maxEntries) {
      const busiest = [...perTopFolder]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${root}/${top}/ (${fmt(count)})`);
      problems.push(
        `dossier cap: ${root}/ has ${fmt(entries)} files and directories (max ${fmt(maxEntries)})` +
          (busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''),
      );
    }
    const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
    if (totalBytes > maxTreeBytes) {
      const largest = [...files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((file) => `${root}/${file.path} (${fmt(file.bytes)} bytes)`);
      problems.push(
        `dossier cap: ${root}/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)}); the largest: ${largest.join(', ')}`,
      );
    }

    const indexFile = files.find((file) => file.path === 'index.html');
    if (directories.includes('index.html')) {
      problems.push(`dossier: ${root}/index.html is a directory, not the page`);
    } else if (indexFile === undefined) {
      problems.push(
        `dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`,
      );
    } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(
        `dossier cap: ${root}/index.html is ${fmt(indexFile.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`,
      );
    }
  }

  // screenshots/: file biasa yang namanya tidak diawali '.', urut nama,
  // sama seperti yang dibaca buildDossier; yang pertama jadi cover.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDirectory(shotsDir)) {
    problems.push(
      'dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
  } else {
    const shots = listDir(shotsDir, 'screenshots/')
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
    if (shots.length === 0) {
      problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > maxShots) {
      problems.push(
        `dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`,
      );
    }
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(
          `dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`,
        );
      }
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) {
        problems.push(
          `dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`,
        );
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const looksPng = head.equals(pngSignature);
      const looksJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!looksPng && !looksJpeg) {
        problems.push(
          `dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`,
        );
      }
    }
  }

  return problems;
}

/** Teks yang dicetak ke stderr saat buildDossier menolak entry ini. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let problems: string[] = [];
  try {
    problems = dossierRefusals(dir, root, caps);
  } catch {
    // Ada file yang hilang di tengah penelusuran; kata-kata buildDossier
    // sendiri di bawah tetap menyebut apa yang ditolaknya.
  }
  if (problems.length === 0) {
    return `main.ts: no dossier.json written: ${err.message}`;
  }
  const reasonWord = problems.length === 1 ? '1 reason' : `${problems.length} reasons`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${reasonWord}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
