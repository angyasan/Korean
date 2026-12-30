// 単語データの点検。単語を足したり直したりしたら実行する：
//   node scripts/check.js          まちがいがないか調べる
//   node scripts/check.js 먹어요   その言葉のカタカナの読みを確かめる
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const cut = (from, to) => {
  const start = html.indexOf(from), end = html.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`index.html に「${from}」が見つかりません`);
  return html.slice(start, end);
};
const data = vm.runInNewContext(cut("const originalData = {", "\n};") + "\n}; originalData");
const toKana = vm.runInNewContext(cut("  const PRON_FIX = [", "  // --- 入門：") + "; toKana");
const lessons = vm.runInNewContext(cut("  const STEPS = [", "  const TYPES = {") + "; ({ STEPS, GRAMMAR, PARTICLE_QUIZ })");

if (process.argv[2]) {
  console.log(toKana(process.argv.slice(2).join(" ")));
  process.exit(0);
}

const errors = [];
const HANGUL = /[가-힣]/, JAPANESE = /[ぁ-ヿ一-鿿]/;
// 代表的な単語の読み。読みの計算（toKana）を直したときに、前に合っていたものが変わらないか確かめる
const READINGS = {
  안녕하세요: "アンニョンハセヨ", 감사합니다: "カムサハムニダ", 학교: "ハッキョ", 먹다: "モクタ", 한국어: "ハングゴ", 좋아요: "チョアヨ",
  괜찮아요: "クェンチャナヨ", 같이: "カチ", 맛없어요: "マドプソヨ", 없어요: "オプソヨ", 읽어요: "イルゴヨ", 축하해요: "チュカヘヨ",
  편의점: "ピョニジョム", 작년: "チャンニョン", 연락: "ヨルラク", "못 마셔요": "モンマショヨ", "안 해요": "アネヨ", 할게요: "ハルケヨ",
  "뭐예요?": "ムォエヨ？", 여덟: "ヨドル", 결혼: "キョロン", 특히: "トゥキ", 월요일: "ウォリョイル", 어떻게: "オットケ", 젊다: "チョムタ",
  친구하고: "チングハゴ", 옆에: "ヨペ", 천천히: "チョンチョニ", 오빠: "オッパ", 의사: "ウィサ"
};
for (const word in READINGS) if (toKana(word) !== READINGS[word]) errors.push(`読みが違う：${word} → ${toKana(word)}（正しくは ${READINGS[word]}）`);

let count = 0;
for (const type in data) {
  const seen = new Set();
  data[type].forEach(item => {
    const at = `${type}「${item.jp}」`;
    count++;
    if (!item.jp || !item.ko) errors.push(`${at}：jp か ko がない`);
    if (!HANGUL.test(item.ko) || JAPANESE.test(item.ko)) errors.push(`${at}：ko がハングルになっていない（${item.ko}）`);
    if (HANGUL.test(item.jp)) errors.push(`${at}：jp にハングルが入っている`);
    if (seen.has(item.ko)) errors.push(`${at}：同じ品詞に ${item.ko} が2つある`);
    seen.add(item.ko);
    if (["verbs", "adjectives"].includes(type)) {
      if (!item.ko.endsWith("다")) errors.push(`${at}：ko は「〜다」の形にする`);
      if (!item.yo || !/[가-힣]요$/.test(item.yo)) errors.push(`${at}：yo（〜요 の形）がない`);
      else if ((item.yo.charCodeAt(item.yo.length - 2) - 0xac00) % 28) errors.push(`${at}：yo の「요」の前にパッチムがある（${item.yo}）`);
    } else if (item.yo) errors.push(`${at}：yo は動詞と形容詞だけ`);
    const ex = item.example || [], exJp = item.exampleJp || [];
    if (!ex.length || ex.length !== exJp.length) errors.push(`${at}：例文と訳の数が合わない`);
    ex.forEach((e, i) => {
      if (!HANGUL.test(e) || JAPANESE.test(e)) errors.push(`${at}：例文がハングルになっていない（${e}）`);
      if (HANGUL.test(exJp[i] || "")) errors.push(`${at}：例文の訳にハングルが入っている`);
    });
    // 読みに直せない文字（ㅋ などの部品や英数字）が残っていないか
    [item.kana || item.ko, item.yo || "", ...ex].forEach(t => { if (/[ㄱ-ㅣ가-힣A-Za-z0-9]/.test(toKana(t))) errors.push(`${at}：カタカナにできない文字がある（${t}）`); });
  });
}
lessons.PARTICLE_QUIZ.forEach(q => {
  if (!q.ko.includes("___") || !q.choices.includes(q.answer) || new Set(q.choices).size !== 4) errors.push(`助詞クイズ「${q.jp}」：空らん・答え・選択肢（4つ）を確認`);
});
lessons.STEPS.forEach(s => (s.letters || []).forEach(l => { if (toKana(l.ch) !== (l.kana || l.read)) errors.push(`入門「${s.title}」${l.ch}：読みが ${toKana(l.ch)} と合わない`); }));

if (errors.length) {
  console.log(`まちがい ${errors.length} 件\n` + errors.join("\n"));
  process.exit(1);
}
console.log(`OK：${count}語（基本 ${Object.values(data).flat().filter(w => w.basic).length}語）、助詞クイズ ${lessons.PARTICLE_QUIZ.length}問、文字 ${lessons.STEPS.flatMap(s => s.letters || []).length}個`);
