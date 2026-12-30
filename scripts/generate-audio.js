// アプリで鳴らす韓国語の音声ファイルを、Google Text-to-Speech で作る（GitHub Actions が自動で動かす）
// - まだ音声がないものだけ作る（何度実行しても大丈夫）
// - 単語データから消えたものの古い音声は削除する
// - 無音などの失敗はやり直し、前後の無音を切り、音量をそろえてから保存する（ffmpeg を使う）
// - GOOGLE_TTS_API_KEY がなければ、何もせずに終わる
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { audioFile, collectTexts } = require("./audio-lib");

const ROOT = path.join(__dirname, "..");
const API_KEY = process.env.GOOGLE_TTS_API_KEY;
const CONCURRENCY = 4;
const SAMPLE_RATE = 24000;
const RATE = 0.9; // 初心者向けに、ほんの少しゆっくり

// 声の候補。上から順に試して、使えたものにそろえる
const CHIRP = "ko-KR-Chirp3-HD-Aoede", NEURAL = "ko-KR-Neural2-A";
const VOICES = {
  // 単語と文：一番自然な声
  words: [{ name: CHIRP, rate: RATE }, { name: CHIRP }, { name: NEURAL, rate: RATE }],
  // 1文字だけ：自然な声は短すぎる言葉が苦手なので、発音が安定している声を使う
  letter: [{ name: NEURAL, rate: RATE }, { name: CHIRP }]
};
const kindOf = text => [...text].length === 1 ? "letter" : "words";

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function synthesize(text, voice) {
  let lastError = "";
  for (let attempt = 0; attempt < 8; attempt++) {
    // 混雑・通信切れのときは、待つ時間を少しずつ延ばしてやり直す（1,2,4,8…最大30秒）
    if (attempt > 0) await sleep(Math.min(30000, 1000 * 2 ** (attempt - 1)));
    let res;
    try {
      res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": API_KEY },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: "ko-KR", name: voice.name },
          audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: SAMPLE_RATE, ...(voice.rate ? { speakingRate: voice.rate } : {}) }
        })
      });
    } catch (e) {
      lastError = `通信エラー: ${e.message}`;
      continue;
    }
    if (res.ok) return Buffer.from((await res.json()).audioContent, "base64");
    const body = (await res.text()).slice(0, 300);
    if (res.status !== 429 && res.status < 500) throw new Error(`status ${res.status}: ${body}`);
    lastError = `status ${res.status}: ${body}`;
  }
  throw new Error(`何度やり直しても作れませんでした（${lastError}）`);
}

// 返ってきた音（WAV）を整えて { pcm, seconds（声の長さ） } にする。声が入っていなければ null
function polish(wav) {
  const at = wav.indexOf("data", 12, "latin1");
  if (wav.toString("latin1", 0, 4) !== "RIFF" || at < 0) throw new Error("音声の形式が違います");
  const pcm = Float32Array.from({ length: (wav.length - at - 8) >> 1 }, (_, i) => wav.readInt16LE(at + 8 + i * 2) / 32768);
  // 0.02秒ごとの大きさを調べて、声が始まるところと終わるところを探す
  const size = SAMPLE_RATE / 50, loud = [];
  for (let i = 0; i + size <= pcm.length; i += size) loud.push(Math.sqrt(pcm.subarray(i, i + size).reduce((sum, v) => sum + v * v, 0) / size));
  const max = Math.max(0, ...loud), voiced = v => v > Math.max(0.004, max * 0.03);
  // 始まりは、声がそのまま続くところ（一瞬の雑音は飛ばす）
  const first = loud.findIndex((v, i) => voiced(v) && loud.slice(i, i + 10).filter(voiced).length >= 5), last = loud.findLastIndex(voiced);
  if (max < 0.03 || first < 0 || last - first < 5) return null;
  // 出だしの息の音まで切らないように、少し余裕を残す
  const cut = pcm.slice(Math.max(0, first * size - SAMPLE_RATE * 0.1), Math.min(pcm.length, (last + 1) * size + SAMPLE_RATE * 0.15));
  // 音量をそろえる（割れない範囲で）
  const body = loud.filter(v => v > max * 0.2), level = Math.sqrt(body.reduce((sum, v) => sum + v * v, 0) / body.length);
  const gain = Math.min(0.13 / level, 0.95 / cut.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  const fade = SAMPLE_RATE * 0.01, out = Buffer.alloc(cut.length * 2);
  cut.forEach((v, i) => out.writeInt16LE(Math.round(v * gain * Math.min(1, i / fade, (cut.length - 1 - i) / fade) * 32767), i * 2));
  return { pcm: out, seconds: (last - first + 1) / 50 };
}
function toMp3(pcm) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-v", "error", "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", "-", "-b:a", "48k", "-f", "mp3", "-"]), out = [];
    p.stdout.on("data", d => out.push(d));
    p.on("error", reject);
    p.on("close", code => code === 0 ? resolve(Buffer.concat(out)) : reject(new Error("ffmpeg で変換できませんでした")));
    p.stdin.end(pcm);
  });
}
async function makeAudio(text, voice) {
  // 1文字あたり0.115秒より短いものは、途中で切れているとみなす
  const enough = (text.match(/[가-힣]/g) || []).length * 0.115;
  let best = null;
  for (const v of [voice, voice, voice, { name: NEURAL, rate: RATE }]) {
    const made = polish(await synthesize(text, v));
    if (made && (!best || made.seconds > best.seconds)) best = made;
    if (best && best.seconds >= enough) break;
    console.log(`  「${text}」が${made ? `短すぎた（${made.seconds}秒）` : "無音だった"}ので、やり直します（${v.name}）`);
  }
  if (!best) throw new Error("何度作っても無音でした");
  return toMp3(best.pcm);
}

async function chooseVoice(kind) {
  for (const voice of VOICES[kind]) {
    try {
      await synthesize(kind === "letter" ? "아" : "안녕하세요", voice);
      console.log(`${kind === "letter" ? "1文字" : "単語と文"}の声：${voice.name}${voice.rate ? `（速さ ${voice.rate}）` : ""}`);
      return voice;
    } catch (e) {
      console.log(`声 ${voice.name}（速さ ${voice.rate || 1}）は使えませんでした: ${e.message}`);
    }
  }
  throw new Error("使える声がありませんでした（キーや API の有効化を確認してください）");
}

async function main() {
  if (!API_KEY) { console.log("GOOGLE_TTS_API_KEY が未設定のため、音声の作成をスキップします。"); return; }
  fs.mkdirSync(path.join(ROOT, "audio"), { recursive: true });

  const wanted = new Map(collectTexts().map(text => [audioFile(text), text]));
  const existing = fs.readdirSync(path.join(ROOT, "audio")).filter(f => f.endsWith(".mp3")).map(f => "audio/" + f);
  const stale = existing.filter(f => !wanted.has(f));
  stale.forEach(f => fs.unlinkSync(path.join(ROOT, f)));
  const have = new Set(existing), todo = [...wanted].filter(([file]) => !have.has(file));
  console.log(`対象 ${wanted.size} 件 / 作成 ${todo.length} 件 / 削除 ${stale.length} 件`);
  if (!todo.length) return;

  const voices = {};
  for (const kind of new Set(todo.map(([, text]) => kindOf(text)))) voices[kind] = await chooseVoice(kind);

  const failed = [], queue = [...todo];
  let done = 0, chars = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const [file, text] = queue.shift();
      try {
        fs.writeFileSync(path.join(ROOT, file), await makeAudio(text, voices[kindOf(text)]));
        chars += text.length;
      } catch (e) { failed.push(`${text}: ${e.message}`); }
      if (++done % 200 === 0) console.log(`  ${done} / ${todo.length}`);
    }
  }));
  console.log(`完了：作成 ${todo.length - failed.length} 件（${chars} 文字）`);
  if (failed.length) {
    console.log(`作れなかったもの ${failed.length} 件:\n` + failed.slice(0, 20).join("\n"));
    if (failed.length === todo.length) process.exit(1); // 一部だけの失敗なら、作れた分は保存する
  }
}

main().catch(err => { console.error(err.message); process.exit(1); });
