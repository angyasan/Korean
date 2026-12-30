// index.html から、単語データ・入門の内容・読みや形を作る関数を取り出す（点検と音声づくりで共通に使う）
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const cut = (from, to) => {
  const start = html.indexOf(from), end = html.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`index.html に「${from}」が見つかりません`);
  return html.slice(start, end);
};
const run = (code, result) => vm.runInNewContext(`${code}\n; (${result})`);

const data = run(cut("const originalData = {", "\n};") + "\n};", "originalData");
const toKana = run(cut("  const PRON_FIX = [", "  // --- 入門："), "toKana");
const lessons = run(cut("  const CHART_ROWS = ", "  const TYPES = {"), "{ STEPS, GRAMMAR, PARTICLE_QUIZ, CHART_ROWS, CHART_COLS, CHART_MIX }");
const { formsOf, speechText } = run(cut("  function pastOf(yo)", "  // --- 音声："), "{ formsOf, speechText }");
const { audioFile, VOICE_TEST } = run(cut("  const VOICE_TEST = ", "  let aiVoice = "), "{ audioFile, VOICE_TEST }");

// アプリの中で鳴らす言葉を、重なりなしで全部集める
function collectTexts() {
  const texts = new Set([VOICE_TEST]);
  const add = text => { if (text && text.trim()) texts.add(text.trim()); };
  for (const type in data) data[type].forEach(raw => {
    const item = { ...raw, type };
    add(speechText(item));
    formsOf(item).forEach(([, text]) => add(text));
    (item.example || []).forEach(add);
  });
  [...lessons.STEPS, ...lessons.GRAMMAR].forEach(step => {
    (step.letters || []).forEach(l => add(l.ch));
    (step.words || []).forEach(([text]) => add(text));
    (step.body || []).forEach(b => {
      if (b.ex) add(b.ex[0]);
      if (b.build) add(b.build);
      (b.words || []).forEach(([text]) => add(text));
      (b.table || []).slice(1).forEach(row => row.slice(1).forEach(add));
    });
  });
  lessons.PARTICLE_QUIZ.forEach(q => add(q.ko.replace("___", q.answer)));
  lessons.CHART_ROWS.forEach(c => lessons.CHART_COLS.forEach(v => add(syllable(c, v))));
  lessons.CHART_MIX.forEach(add);
  return [...texts];
}
function syllable(c, v) {
  const L = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", V = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
  return String.fromCharCode(0xac00 + (L.indexOf(c) * 21 + V.indexOf(v)) * 28);
}

module.exports = { data, toKana, lessons, audioFile, collectTexts };
