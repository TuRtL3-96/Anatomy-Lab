// FILENAME: anatomy_extras.js
// 動態彙整腳本：自動掃描已載入的所有 window.ANATOMY_CARDS（含 M106 / M107 / M110 / M111 及未來新增考次）
// 自動產生 window.MUST_KNOW、window.DISPUTE_RULES、window.PK_GROUPS，無需手動維護靜態索引。
(function () {
  "use strict";

  var cards = Array.isArray(window.ANATOMY_CARDS) ? window.ANATOMY_CARDS : [];

  var REGION_ORDER = {
    head_neck: 1,
    thorax: 2,
    abdomen: 3,
    pelvis: 4,
    back_ul: 5,
    ll: 6,
    neuro: 7
  };

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function cleanText(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  }

  function stripStepHeader(s) {
    return cleanText(s).replace(/^【[^】]+】\s*/, "");
  }

  function truncate(s, maxLen) {
    var t = cleanText(s);
    if (t.length <= maxLen) return t;
    var cut = t.slice(0, maxLen);
    var lastStop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("；"), cut.lastIndexOf("！"));
    if (lastStop >= Math.floor(maxLen * 0.55)) {
      return cut.slice(0, lastStop + 1);
    }
    return cut.replace(/[，、：；\s]+$/, "") + "…";
  }

  function firstImg(c) {
    return (c && Array.isArray(c.imgs) && c.imgs.length) ? c.imgs[0] : "";
  }

  function hasBeSpecificFlag(c) {
    var hay = (c.dispute || "") + " " + (c.warn || "") + " " + (c.spellWarn || "") + " " + ((c.steps || []).join(" "));
    return /be\s+specific/i.test(hay);
  }

  function hasStrictRuleFlag(c) {
    var d = c.dispute || "";
    return /be\s+specific/i.test(d) ||
      /只寫.{0,24}(扣|不給|0\s*分|零分|全錯|半對|無法拿分|不能拿分)|不可只寫|必須寫出|務必寫出/.test(d);
  }

  // 將同一解剖構造的不同寫法（大小寫、muscle/m.、側別、常見同義名）正規化以便跨屆統計頻率
  function normalizeStructureKey(ans) {
    var s = String(ans || "").toLowerCase().trim();
    s = s.replace(/\s*\([^)]*\)\s*/g, " ");
    s = s.split("/")[0].trim();
    s = s.replace(/['’]/g, "");
    s = s.replace(/\b(left|right|lt|rt)\b/g, " ");
    s = s.replace(/\bpost\.\b/g, "posterior");
    s = s.replace(/\bant\.\b/g, "anterior");
    s = s.replace(/\binf\.\b/g, "inferior");
    s = s.replace(/\bsup\.\b/g, "superior");
    s = s.replace(/\bmed\.\b/g, "medial");
    s = s.replace(/\blat\.\b/g, "lateral");
    s = s.replace(/\bm\./g, "muscle");
    s = s.replace(/\bn\./g, "nerve");
    s = s.replace(/\ba\./g, "artery");
    s = s.replace(/\bv\./g, "vein");
    s = s.replace(/\blig\./g, "ligament");
    s = s.replace(/\bperoneal\b/g, "fibular");
    s = s.replace(/\babducens\b/g, "abducent");
    s = s.replace(/\blumbricalis\b/g, "lumbrical");
    s = s.replace(/\bspinal accessory nerve\b/g, "accessory nerve");
    s = s.replace(/\blateral cutaneous nerve of thigh\b/g, "lateral femoral cutaneous nerve");
    s = s.replace(/\bhamstring part of adductor magnus\b/g, "adductor magnus hamstring part");
    s = s.replace(/\bposterior belly of digastric\b/g, "digastric posterior belly");
    s = s.replace(/\banterior belly of digastric\b/g, "digastric anterior belly");
    s = s.replace(/[^a-z0-9]+/g, " ").trim();
    // 移除結尾選擇性的 muscle 字樣，避免 "Mylohyoid" 與 "Mylohyoid muscle" 分裂
    s = s.replace(/\s+muscle$/g, "").trim();
    return s;
  }

  function groupKeyForCard(c) {
    var nk = normalizeStructureKey(c.ans);
    // 手部與足部的骨間肌、蚓狀肌同名但部位不同，依分區區隔
    if (/\b(interosseous|lumbrical)\b/.test(nk)) {
      return (c.region || "other") + "::" + nk;
    }
    return nk;
  }

  // =========================================================
  // 1. 動態產生 window.DISPUTE_RULES（歷屆爭議給分與 Be Specific 速查表）
  // =========================================================
  var disputeRules = [];
  cards.forEach(function (c) {
    var dText = cleanText(c.dispute);
    var wText = cleanText([c.warn, c.spellWarn].filter(Boolean).join(" "));
    var beSpec = hasBeSpecificFlag(c);
    var strictRule = hasStrictRuleFlag(c);

    if (!dText && !beSpec) return;

    var finalDispute = dText ||
      "現場號碼牌標註「Be Specific」：須精確寫出完整構造名稱，不可只寫大類總稱。";

    disputeRules.push({
      cardId: c.id,
      img: firstImg(c),
      examId: c.examId,
      examLabel: c.examLabel || c.examId,
      qNum: c.qNum,
      region: c.region,
      regionLabel: c.regionLabel || c.region,
      ans: c.ans,
      zh: c.zh || "",
      dispute: finalDispute,
      warn: wText,
      beSpecific: beSpec || strictRule
    });
  });

  // =========================================================
  // 2. 動態產生 window.MUST_KNOW（S 級零容忍陷阱 + A 級高頻核心）
  // =========================================================
  var grouped = {};
  var groupList = [];
  cards.forEach(function (c, idx) {
    var gk = groupKeyForCard(c);
    if (!gk) return;
    if (!grouped[gk]) {
      grouped[gk] = { key: gk, cards: [], firstIdx: idx };
      groupList.push(grouped[gk]);
    }
    grouped[gk].cards.push(c);
  });

  function pickRepresentative(arr) {
    var best = arr[0];
    var bestScore = -1;
    arr.forEach(function (c) {
      var score = 0;
      if (firstImg(c)) score += 20;
      if (hasBeSpecificFlag(c)) score += 12;
      if (cleanText(c.dispute)) score += 6;
      if (cleanText(c.warn)) score += 4;
      if (c.steps && c.steps.length >= 2) score += 2;
      if (score >= bestScore) {
        bestScore = score;
        best = c;
      }
    });
    return best;
  }

  function extractCue(c) {
    var steps = Array.isArray(c.steps) ? c.steps : [];
    var raw = steps[1] || steps[2] || steps[0] || "";
    return truncate(stripStepHeader(raw), 95);
  }

  function extractTrap(c, groupCards) {
    var d = cleanText(c.dispute);
    var w = cleanText([c.spellWarn, c.warn].filter(Boolean).join(" "));
    if (!d) {
      for (var i = 0; i < groupCards.length; i++) {
        if (cleanText(groupCards[i].dispute)) {
          d = cleanText(groupCards[i].dispute);
          break;
        }
      }
    }
    if (d && w) {
      return truncate(d + " " + w, 118);
    }
    return truncate(w || d || "考場高頻構造，務必寫準完整英文拼字與左右/前後方位詞。", 118);
  }

  function buildFreqLabel(groupCards, isBeSpec) {
    var count = groupCards.length;
    if (count >= 2) {
      var refs = groupCards.map(function (c) {
        return (c.examLabel || c.examId) + " Q" + pad2(c.qNum);
      });
      var base = "歷屆出現 " + count + " 次（" + refs.join("、") + "）";
      return isBeSpec ? (base + " · ⚡ Be Specific") : base;
    }
    if (isBeSpec) return "⚡ 現場 Be Specific 零容忍陷阱";
    return "⚖️ 高風險給分地雷";
  }

  var tierSCandidates = [];
  var tierACandidates = [];
  var fallbackSingleByRegion = {};

  groupList.forEach(function (g) {
    var arr = g.cards;
    var count = arr.length;
    var examSet = {};
    arr.forEach(function (c) { examSet[c.examId] = true; });
    var distinctExams = Object.keys(examSet).length;

    var isBeSpec = arr.some(hasBeSpecificFlag);
    var hasHarshDispute = arr.some(function (c) {
      return /全錯|0\s*分|零分|不給分|扣分|半對/.test(c.dispute || "");
    });
    var hasStrongTrap = arr.some(function (c) {
      return /雙胞胎|大魔王|致命|頭號|零容忍|必考|陷阱|拼字|搞混|誤認/.test((c.warn || "") + " " + (c.spellWarn || "") + " " + (c.dispute || ""));
    });
    var rep = pickRepresentative(arr);

    var entry = {
      cardId: rep.id,
      img: firstImg(rep),
      tier: "A",
      examLabel: rep.examLabel || rep.examId,
      qNum: rep.qNum,
      region: rep.region,
      regionLabel: rep.regionLabel || rep.region,
      en: rep.ans,
      zh: rep.zh || "",
      freq: buildFreqLabel(arr, isBeSpec),
      cue: extractCue(rep),
      trap: extractTrap(rep, arr),
      _count: count,
      _distinctExams: distinctExams,
      _beSpec: isBeSpec ? 1 : 0,
      _score: (distinctExams * 10) + (count * 5) + (isBeSpec ? 15 : 0) + (hasHarshDispute ? 6 : 0) + (hasStrongTrap ? 4 : 0)
    };

    if (distinctExams >= 3 || isBeSpec || (distinctExams >= 2 && hasHarshDispute)) {
      entry.tier = "S";
      tierSCandidates.push(entry);
    } else if (count >= 2) {
      entry.tier = "A";
      tierACandidates.push(entry);
    } else if (hasHarshDispute && hasStrongTrap) {
      var r = rep.region || "other";
      if (!fallbackSingleByRegion[r]) fallbackSingleByRegion[r] = [];
      fallbackSingleByRegion[r].push(entry);
    }
  });

  // 確保每個分區（特別是胸腔、腹腔等跨屆重複較少者）在 A 級都有精選高風險地雷覆蓋
  Object.keys(fallbackSingleByRegion).forEach(function (reg) {
    var existingInReg = tierSCandidates.filter(function (x) { return x.region === reg; }).length +
      tierACandidates.filter(function (x) { return x.region === reg; }).length;
    var need = Math.max(4, 10 - existingInReg);
    var pool = fallbackSingleByRegion[reg].sort(function (a, b) {
      return (b._score - a._score) || (a.qNum - b.qNum);
    });
    pool.slice(0, need).forEach(function (item) {
      item.tier = "A";
      tierACandidates.push(item);
    });
  });

  function sortMust(a, b) {
    return (b._distinctExams - a._distinctExams) ||
      (b._count - a._count) ||
      (b._beSpec - a._beSpec) ||
      ((REGION_ORDER[a.region] || 99) - (REGION_ORDER[b.region] || 99)) ||
      (a.qNum - b.qNum);
  }

  tierSCandidates.sort(sortMust);
  tierACandidates.sort(sortMust);

  var mustKnow = tierSCandidates.concat(tierACandidates).map(function (m) {
    return {
      cardId: m.cardId,
      img: m.img,
      tier: m.tier,
      examLabel: m.examLabel,
      qNum: m.qNum,
      region: m.region,
      regionLabel: m.regionLabel,
      en: m.en,
      zh: m.zh,
      freq: m.freq,
      cue: m.cue,
      trap: m.trap
    };
  });

  // =========================================================
  // 3. 動態配對 window.PK_GROUPS（跨屆雙胞胎／多胞胎大體對照 PK 區）
  //    會自動從目前載入的所有題庫（含 M106）配對真實題卡與照片
  // =========================================================
  var PK_TEMPLATES = [
    // ---------- 頭頸部 ----------
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "喉部三大神經：喉內 vs. 喉返 vs. 喉下神經",
      summary: "秒分界線：穿「甲狀舌骨膜」入喉管上方感覺＝Internal laryngeal n.；在「氣管食道溝」上行尚未入喉＝Recurrent laryngeal n.；穿過下咽縮肌下緣入喉後改名＝Inferior laryngeal n.。",
      slots: [
        { match: /^internal laryngeal nerve/i, clue: "伴隨喉上動脈穿過甲狀舌骨膜，負責聲帶以上喉黏膜感覺。" },
        { match: /^(right |left )?recurrent laryngeal nerve/i, clue: "沿氣管食道溝上行（右側繞鎖骨下動脈、左側繞主動脈弓），尚未進入喉部。" },
        { match: /^inferior laryngeal nerve/i, clue: "喉返神經穿過下咽縮肌下緣進入喉後肌群（環甲關節後方）後的改名終末段。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "中耳鼓室雙胞胎：鼓索神經 vs. 鼓膜張肌肌腱",
      summary: "兩者皆橫越中耳鼓室並貼近錘骨柄：Chorda tympani 呈柔和弧線夾在錘骨柄與砧骨長腳之間；Tensor tympani tendon 則是從匙狀突急轉 90 度向外拉住錘骨柄上端的白色短腱。",
      slots: [
        { match: /^chorda tympani/i, clue: "源自顏面神經（CN VII），橫跨錘骨柄內面與砧骨長腳之間，傳遞舌前 2/3 味覺與副交感纖維。" },
        { match: /^tensor tympani/i, clue: "源自 V3 支配，白色細腱由匙狀突急轉 90° 附著於錘骨柄上端，拉緊鼓膜防巨響。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "眼眶睫神經三兄弟：鼻睫 vs. 長睫 vs. 短睫神經",
      summary: "分流關鍵看「有沒有經過睫狀神經節」：Nasociliary n. 是跨視神經上方的 V1 主幹；Long ciliary n. 直接由鼻睫發出不經神經節；Short ciliary n. 則是從睫狀神經節成束包圍視神經穿入眼球後極。",
      slots: [
        { match: /^nasociliary nerve/i, clue: "V1 主幹分支，在眼眶內由外向內斜跨視神經上方走往眶內側壁。" },
        { match: /^long ciliary nerve/i, clue: "直接發自鼻睫神經（繞過睫狀神經節），攜帶角膜感覺與瞳孔擴大肌交感纖維。" },
        { match: /^short ciliary nerve/i, clue: "自睫狀神經節向前發出多條細絲，成束環繞視神經後極穿入鞏膜。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "口底與舌骨上肌層：二腹肌 vs. 下頜舌骨肌 vs. 舌骨舌肌",
      summary: "由淺到深分層記憶：最淺為二腹肌（前腹＋中間腱＋後腹）；中層形成口底吊床並遮蓋下層的是下頜舌骨肌（Mylohyoid）；最深層呈四方形、外側走舌下神經而深面走舌動脈的是舌骨舌肌（Hyoglossus）。",
      slots: [
        { match: /^digastric muscle.*anterior|^anterior belly of digastric/i, clue: "位居口底最淺層、貼於下頜舌骨肌下方，V3 下頜舌骨神經支配。" },
        { match: /^posterior belly of digastric|^digastric muscle.*posterior/i, clue: "起自乳突切跡斜向前下，與莖突舌骨肌並列，由顏面神經 CN VII 支配。" },
        { match: /^digastric muscle.*intermediate/i, clue: "纖維滑車錨定於舌骨體與大角交界，是前後腹交會轉折的銀白肌腱。" },
        { match: /^mylohyoid( muscle)?$/i, clue: "構成口底肌性吊床，左右纖維匯於正中縫，上方藏舌下腺與舌神經。" },
        { match: /^hyoglossus/i, clue: "四方形深層舌外肌，表面緊貼舌下神經（CN XII），深面夾行舌動脈。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "鼻腔外側壁與開口：篩泡 vs. 中篩竇開口 vs. 蝶篩隱窩",
      summary: "看針尖插在「凸面」還是「凹洞」：插在光滑圓隆本體多考 Ethmoidal bulla；針尖明確探入篩泡上小孔則考 Opening of middle ethmoidal sinus；上鼻甲後上方的小凹槽則是蝶竇開口處 Sphenoethmoidal recess。",
      slots: [
        { match: /^ethmoidal bulla/i, clue: "掀開中鼻甲後最顯眼的光滑圓凸隆起本體（內含中篩竇氣房）。" },
        { match: /^opening of middle ethmoidal/i, clue: "針尖直接探入篩泡表面／上緣的小孔開口，務必寫出 opening of。" },
        { match: /^sphenoethmoidal recess/i, clue: "位於上鼻甲後上方與蝶骨體之間的頂部凹陷，蝶竇直接開口於此。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "口周表情肌雙胞胎：提上唇肌 vs. 提口角肌",
      summary: "分層＋終點秒殺：Levator labii superioris 位置較「淺」且垂直往下拉起上唇；Levator anguli oris 藏在其「深層」（犬齒窩）並斜向下方拉起嘴角，兩肌之間常夾行眶下神經血管。",
      slots: [
        { match: /^levator labii superioris$/i, clue: "較淺層，起自眶下緣（眶下孔正上方），垂直向下止於上唇皮膚。" },
        { match: /^levator anguli oris$/i, clue: "較深層，起自上頜骨犬齒窩（眶下孔下方），斜向下外止於口角。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "臉頰橫行構造大混淆：頰神經（V3）vs. 腮腺管 vs. 顏面神經分支",
      summary: "絕不混淆感覺與運動：Buccal nerve 是 V3 純感覺支，自顳下窩深處斜向下前走頰肌表面；Parotid duct 是較粗白管橫越咬肌穿入頰肌；Facial nerve 各分支（顴支、下頜緣支）則從腮腺淺層放射支配表情肌。",
      slots: [
        { match: /^buccal nerve$/i, clue: "V3 前幹唯一感覺支，自冠狀突前緣斜向下前貼頰肌外表面，不管頰肌運動。" },
        { match: /^parotid duct/i, clue: "白色粗實導管，於顴弓下方一指寬處水平橫越咬肌表面並穿破頰肌。" },
        { match: /^facial nerve,?\s*(marginal mandibular|zygomatic)/i, clue: "CN VII 運動分支，從腮腺邊緣放射而出支配臉部表情肌。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "硬腭、鼻中隔與翼管深層神經：鼻腭 vs. 大腭 vs. 翼管神經",
      summary: "三者皆與翼腭神經節相連：Nerve of pterygoid canal 藏在蝶竇正下方鑿開的骨管內；Nasopalatine n. 斜跨鼻中隔犁骨直奔門齒管；Greater palatine n. 自大腭孔穿出沿硬腭外側向前。",
      slots: [
        { match: /^nerve of pterygoid canal|^vidian nerve/i, clue: "由岩大＋岩深神經會合，水平行於蝶竇底正下方的翼管骨道內，3 度考出！" },
        { match: /^nasopalatine nerve/i, clue: "鼻中隔表面最長主幹，沿犁骨由後上斜向前下穿過門齒管。" },
        { match: /^greater palatine nerve/i, clue: "自硬腭後外側大腭孔穿出，伴隨大腭動脈貼硬腭骨面向前分支。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "喉軟骨與喉內肌核心組：環狀軟骨 vs. 杓狀軟骨 vs. 環杓後肌 vs. 甲杓肌",
      summary: "記功能與外型：環狀軟骨是唯一完整印章戒環；杓狀軟骨是喉後壁成對小三角錐；環杓後肌貼在環狀軟骨背面呈扇形（唯一開聲門肌肉）；甲杓肌位在聲帶外側構成聲帶本體。",
      slots: [
        { match: /^cricoid cartilage/i, clue: "唯一完整環形喉軟骨，前弓低窄、後板高寬如印章戒。" },
        { match: /^arytenoid cartilage/i, clue: "坐落於環狀軟骨板上緣，橫切面見喉腔後壁成對並排小三角形軟骨。" },
        { match: /^posterior cricoarytenoid/i, clue: "環狀軟骨板背面成對扇形肌，唯一能外展聲帶打開聲門的救命肌。" },
        { match: /^thyroarytenoid/i, clue: "甲狀軟骨內面往杓狀軟骨走行的聲帶旁肌，收縮可縮短放鬆聲帶。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "上眼眶頂層雙胞胎：提上眼瞼肌 vs. 上斜肌",
      summary: "眼眶俯視秒分：最頂層寬扁直行往眼瞼的是 Levator palpebrae superioris（CN III）；沿內上壁前走並提早收束成圓索狀長肌腱、準備穿滑車折返的是 Superior oblique（CN IV）。",
      slots: [
        { match: /^levator palpebrae superioris/i, clue: "位於上直肌正上方、眼眶最頂層的寬扁帶狀肌，動眼神經（CN III）支配。" },
        { match: /^superior oblique/i, clue: "沿眼眶內上緣前行並收束成細圓白腱繞過滑車（trochlea），滑車神經（CN IV）支配。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "頸深部神經節三胞胎：結狀（迷走下）vs. 頸中交感 vs. 椎神經節",
      summary: "先認走在哪條幹上：長在「迷走神經本體」剛出頸靜脈孔下方的是 Nodose ganglion；長在後方椎前「交感幹」甲狀腺下動脈旁的是頸中交感神經節；位在更下方貼近椎動脈起點前方的是椎神經節。",
      slots: [
        { match: /^nodose ganglion|^inferior ganglion of vagus/i, clue: "迷走神經出頸靜脈孔正下方的長紡錘狀膨大，內含內臟感覺神經元。" },
        { match: /^middle cervical (sympathetic )?ganglion/i, clue: "交感神經幹 C6 高度小節，緊鄰甲狀腺下動脈轉彎處。" },
        { match: /^vertebral ganglion/i, clue: "位於交感幹較低處、緊貼椎動脈起始段前方的交感神經節。" }
      ]
    },
    {
      region: "head_neck",
      regionLabel: "頭頸部",
      title: "軟腭雙胞胎：腭帆張肌 vs. 腭帆提肌",
      summary: "口訣「張在前外垂直下、提在後內斜入腭」：Tensor veli palatini（V3 支配）較靠前外側、垂直向下繞翼鉤；Levator veli palatini（CN X 支配）較靠後內側、斜行直接進入軟腭。",
      slots: [
        { match: /^tensor veli palatini/i, clue: "鼻咽內側面觀較靠前外側、纖維幾乎垂直向下繞翼鉤，唯一 V3 支配的軟腭肌。" },
        { match: /^levator veli palatini/i, clue: "位於咽鼓管軟骨下方偏後內側，斜行直接拉起軟腭，由迷走神經咽叢支配。" }
      ]
    },

    // ---------- 胸腔 ----------
    {
      region: "thorax",
      regionLabel: "胸腔",
      title: "肺門血管雙胞胎：肺動脈 vs. 肺靜脈（含下肺靜脈）",
      summary: "肺門結構口訣「RALS」＋位置高度：Pulmonary artery 管壁較厚較圓、左肺門位於最高處；Pulmonary vein 管壁較薄扁塌，位於肺門最前方與最下方（下肺靜脈坐落肺門最底端）。",
      slots: [
        { match: /^pulmonary artery/i, clue: "管壁較厚具彈性不易塌陷，左肺位於支氣管上方，右肺位於支氣管前下方。" },
        { match: /^inferior pulmonary vein/i, clue: "位於肺門最底端、緊貼肺韌帶上方，Be Specific 必考精確寫法！" },
        { match: /^pulmonary vein$/i, clue: "管壁薄而扁塌，位於肺門前下方將含氧血送回左心房。" }
      ]
    },
    {
      region: "thorax",
      regionLabel: "胸腔",
      title: "胸壁最內層肌雙胞胎：最內肋間肌 vs. 肋下肌",
      summary: "兩者皆位於胸壁最內面並蓋在肋間神經血管內側，但跨越肋骨數目不同：Innermost intercostal 只接相鄰 2 根肋骨；Subcostalis 位於後下胸壁內面，纖維斜行跨越 2～3 根肋骨。",
      slots: [
        { match: /^innermost intercostal/i, clue: "位於側胸壁內面、僅跨越相鄰上下兩根肋骨，與內肋間肌之間夾行 VAN。" },
        { match: /^subcostalis/i, clue: "位於後下胸壁近肋角內面，肌束較長並明顯跨越超過一個肋間隙。" }
      ]
    },
    {
      region: "thorax",
      regionLabel: "胸腔",
      title: "右心室內景三巨頭：節制帶 vs. 中隔乳頭肌 vs. 動脈圓錐（漏斗部）",
      summary: "打開右心室壁秒分三區：橫跨心室中隔到前乳頭肌的肌肉橋＝Moderator band；長在中隔面上小小錐狀連著腱索＝Septal papillary muscle；最上方通往肺動脈瓣的光滑無肉柱區＝Infundibulum。",
      slots: [
        { match: /^moderator band|^septomarginal trabecula/i, clue: "橫橋狀肉柱連接心室中隔與前乳頭肌基部，內含房室束右束枝。" },
        { match: /^septal papillary muscle/i, clue: "體積最小、直接附著在心室中隔壁上並發出腱索至三尖瓣中隔葉。" },
        { match: /^infundibulum|^conus arteriosus/i, clue: "右心室前上方光滑漏斗形流出道，直接向上銜接肺動脈半月瓣。" }
      ]
    },
    {
      region: "thorax",
      regionLabel: "胸腔",
      title: "後縱膈與右肺內側面壓跡：半奇靜脈 vs. 奇靜脈溝 vs. 上腔靜脈溝",
      summary: "分清「血管本體」與「肺臟壓跡」：Hemiazygos vein 走在胸椎左下側縱行；右肺內側面跨過肺門上方的拱橋凹槽是 Groove for azygos vein；肺門前上方垂直寬凹槽則是 Groove for SVC。",
      slots: [
        { match: /^hemiazygos vein/i, clue: "走在左側下胸椎旁，約 T8–T9 水平橫跨脊柱匯入奇靜脈。" },
        { match: /^groove for azygos vein/i, clue: "右肺內側面跨過右肺根上方、呈彎弓狀的深凹壓跡。" },
        { match: /^groove for superior vena cava/i, clue: "右肺內側面位於肺門前上方、近似垂直走向的寬淺靜脈壓跡。" }
      ]
    },

    // ---------- 腹腔 ----------
    {
      region: "abdomen",
      regionLabel: "腹腔",
      title: "大腸結腸帶雙胞胎：游離結腸帶 vs. 網膜結腸帶",
      summary: "Be Specific 零容忍題！大腸三條縱肌帶：毫無腹膜或網膜附著、正面一眼看清的是 Free tenia coli（taenia libera）；附著大網膜或成排大網膜脂垂的是 Omental tenia coli。",
      slots: [
        { match: /^free tenia coli|^taenia libera/i, clue: "升／降結腸最前表面裸露無附著物的寬帶，現場貼有 Be Specific 警告！" },
        { match: /^omental tenia coli|^taenia omentalis/i, clue: "位於後外側（橫結腸為前上方），為大網膜與脂垂附著之結腸帶。" }
      ]
    },
    {
      region: "abdomen",
      regionLabel: "腹腔",
      title: "十二指腸膽胰交會雙胞胎：十二指腸大乳頭 vs. 肝胰壺腹",
      summary: "認明看的是「黏膜表面開口」還是「壁內膨大管道」：Major duodenal papilla 是十二指腸降部內後壁黏膜上的肉粒突起；Hepatopancreatic ampulla（Vater 壺腹）則是總膽管與主胰管在壁內匯合膨大的腔室。",
      slots: [
        { match: /^major duodenal papilla/i, clue: "剖開十二指腸第二部後，位於後內壁縱皺襞下端的明顯黏膜乳頭突起。" },
        { match: /^hepatopancreatic ampulla/i, clue: "總膽管與主胰管匯合而成的膨大管道本體，開口於十二指腸大乳頭。" }
      ]
    },
    {
      region: "abdomen",
      regionLabel: "腹腔",
      title: "腎臟剖面集尿系統雙胞胎：腎乳頭 vs. 大腎盞",
      summary: "順著尿液流向由外往內排隊：腎錐體尖端伸出像小奶嘴的是 Renal papillae → 套住它的小杯子是 Minor calyx → 數個小腎盞匯合而成的寬漏斗分支就是 Major calyx → 最後匯入腎盂。",
      slots: [
        { match: /^renal papilla/i, clue: "腎髓質錐體最內側的圓鈍尖端突起，直接向小腎盞滴出尿液。" },
        { match: /^major calyx/i, clue: "由 2～3 個小腎盞匯集而成的較寬通道，再往內即匯合成腎盂。" }
      ]
    },
    {
      region: "abdomen",
      regionLabel: "腹腔",
      title: "Calot 膽囊三角雙胞胎：膽囊管 vs. 膽囊動脈",
      summary: "膽囊頸旁兩條必認構造：Cystic duct 管壁較厚、內具螺旋瓣（spiral fold）且向下匯入總肝管；Cystic artery 管徑較細、多自右肝動脈在肝總管後方發出，行於 Calot 三角內供應膽囊。",
      slots: [
        { match: /^cystic duct/i, clue: "從膽囊頸延伸而出、內有螺旋瓣，與總肝管會合形成總膽管。" },
        { match: /^cystic artery/i, clue: "多源自右肝動脈，穿行於肝膽三角（Calot triangle）直達膽囊壁。" }
      ]
    },
    {
      region: "abdomen",
      regionLabel: "腹腔",
      title: "腹直肌鞘雙胞胎：腹直肌 vs. 錐狀肌",
      summary: "打開前腹壁腹直肌鞘最下端：貫穿整條腹部並被白色腱劃分節的是 Rectus abdominis；緊貼在腹直肌最下端「前面」、起自恥骨呈小三角形拉緊白線的是 Pyramidalis（約 20% 人天生缺如）。",
      slots: [
        { match: /^rectus abdominis/i, clue: "縱貫前腹壁中線兩側的長帶狀肌，表面有橫向白色腱劃分節。" },
        { match: /^pyramidalis/i, clue: "位於腹直肌最下端前面、恥骨聯合正上方的小三角形肌肉。" }
      ]
    },

    // ---------- 骨盆與會陰 ----------
    {
      region: "pelvis",
      regionLabel: "骨盆與會陰",
      title: "女性子宮卵巢韌帶三胞胎：子宮圓韌帶 vs. 卵巢懸韌帶 vs. 卵巢繫膜",
      summary: "三個常考名詞秒殺：往前外側鑽進腹股溝管＝Round ligament of uterus；從骨盆側壁拉向卵巢外端且內包卵巢血管＝Suspensory ligament of ovary；闊韌帶向後分出薄腹膜直連卵巢門＝Mesovarium。",
      slots: [
        { match: /^round ligament of uterus/i, clue: "起自子宮角前下方，斜向前外側穿過深腹股溝環走向大陰唇，不含大血管。" },
        { match: /^suspensory ligament of ovary/i, clue: "又稱骨盆漏斗韌帶，跨越外髂血管連接卵巢上外極，內包卵巢動靜脈。" },
        { match: /^mesovarium/i, clue: "闊韌帶向後摺疊直接懸吊固定卵巢門的薄腹膜短片（Be Specific 必考）。" }
      ]
    },
    {
      region: "pelvis",
      regionLabel: "骨盆與會陰",
      title: "骨盆底提肛肌家族：提肛肌 vs. 恥骨直腸肌 vs. 提肛肌腱弓",
      summary: "遇到 Be Specific 千萬別只寫 Levator ani！最內側繞住直腸肛門交界形成 U 型吊帶的是 Puborectalis；在骨盆側壁閉孔內肌筋膜上呈白色弓狀增厚起點線的則是 Tendinous arch of levator ani。",
      slots: [
        { match: /^levator ani$/i, clue: "構成骨盆膈主要漏斗底板的肌群總稱（含恥骨直腸、恥骨尾骨、髂骨尾骨肌）。" },
        { match: /^puborectalis/i, clue: "提肛肌最內側肥厚 U 型吊帶，繞過直腸後方維持肛直腸角（Be Specific）。" },
        { match: /^tendinous arch of levator ani/i, clue: "附於閉孔內肌筋膜表面、由恥骨連向坐骨棘的白色弧形腱弓起點線。" }
      ]
    },
    {
      region: "pelvis",
      regionLabel: "骨盆與會陰",
      title: "陰部神經會陰分支大 PK：下直腸 vs. 會陰淺枝 vs. 後陰唇 vs. 陰蒂背神經",
      summary: "由後往前依序點名：最先往內奔向肛門＝Inferior rectal n.；往前入淺會陰袋皮下＝Superficial perineal n.（終末走向大陰唇＝Posterior labial n.）；最深層緊貼恥骨下枝直奔前方＝Dorsal nerve of clitoris/penis。",
      slots: [
        { match: /^inferior rectal nerve/i, clue: "由陰部管最先分出，向內橫跨坐骨肛門窩支配肛門外括約肌與肛周皮膚。" },
        { match: /^superficial perineal nerve/i, clue: "向前走入淺會陰袋皮下層（注意拼字 perineal，勿與小腿 peroneal 混淆）。" },
        { match: /^posterior labial nerve/i, clue: "會陰神經淺枝在女性的終末皮支，分布於大陰唇後部皮膚。" },
        { match: /^dorsal nerve of (clitoris|penis)/i, clue: "陰部神經最深前段終末支，貼近恥骨下枝與會陰膜上行至陰蒂／陰莖背側。" }
      ]
    },
    {
      region: "pelvis",
      regionLabel: "骨盆與會陰",
      title: "男性半骨盆前下三寶：尿道球腺 vs. 恥骨前列腺韌帶 vs. 精阜",
      summary: "男性矢狀切面必認座標：恥骨聯合背面連向前列腺前壁的短筋膜帶＝Puboprostatic lig.；前列腺部尿道後壁中央隆起＝Seminal colliculus；前列腺下方、膜部尿道旁豌豆小腺體＝Bulbourethral gland（Cowper's）。",
      slots: [
        { match: /^puboprostatic ligament/i, clue: "橫跨恥骨聯合背面與前列腺前側之間的短厚骨盆筋膜帶（女性對應恥骨膀胱韌帶）。" },
        { match: /^bulbourethral gland|^cowper/i, clue: "包埋於膜部尿道後外側會陰深袋、緊鄰尿道球上緣的豌豆大球狀小腺體。" },
        { match: /^seminal colliculus/i, clue: "前列腺部尿道後壁中線縱嵴上的圓丘隆起，兩側為射精管開口。" }
      ]
    },

    // ---------- 背部與上肢 ----------
    {
      region: "back_ul",
      regionLabel: "背部與上肢",
      title: "枕下三角與深背短肌群：頭上斜肌 vs. 頭下斜肌 vs. 頭後小直肌 vs. 迴旋肌",
      summary: "記住起止點方向秒殺：頭上斜肌自 C1 橫突「向上外」連枕骨；頭下斜肌自 C2 棘突「橫向外」連 C1 橫突（枕大神經繞其下緣）；頭後小直肌最靠中線不圍三角；迴旋肌則貼胸椎板（短跨 1 節、長跨 2 節）。",
      slots: [
        { match: /^obliquus capitis superior/i, clue: "起自 C1 橫突斜向上內止於枕骨，構成枕下三角的外上界。" },
        { match: /^obliquus capitis inferior/i, clue: "起自 C2 棘突橫向外至 C1 橫突，構成枕下三角下界（枕大神經繞其下緣）。" },
        { match: /^rectus capitis posterior minor/i, clue: "起自 C1 後結節止於枕骨最靠正中線處，不構成枕下三角邊界。" },
        { match: /^rotatores breves/i, clue: "最深層橫突棘肌，由下椎橫突斜向上內跨 1 節止於相鄰上位椎板。" },
        { match: /^rotatores longus/i, clue: "由下椎橫突斜向上內跨越 2 個椎節止於上位椎板，與短迴旋肌並存胸段。" }
      ]
    },
    {
      region: "back_ul",
      regionLabel: "背部與上肢",
      title: "前臂與手部五大高危神經：骨間前 vs. 骨間後 vs. 橈淺 vs. 尺深 vs. 正中返枝",
      summary: "全都是 Be Specific 殺手！貼骨間膜前面＝AIN；穿出旋後肌到背側散開＝PIN；藏肱橈肌下純感覺往虎口＝Radial superficial；穿小魚際橫跨掌深＝Ulnar deep；出腕管急轉往大魚際＝Median recurrent。",
      slots: [
        { match: /^anterior interosseous nerve/i, clue: "正中神經純運動深枝，緊貼骨間膜前面伴行骨間前動脈支配 FPL、FDP(外半)、PQ。" },
        { match: /^posterior interosseous nerve/i, clue: "橈神經深枝穿出旋後肌下緣至前臂背側後改名，呈扇形支配背室伸肌。" },
        { match: /^superficial branch of radial nerve/i, clue: "純感覺支，走於肱橈肌深面、於前臂遠端繞至手背虎口。" },
        { match: /^deep branch of ulnar nerve/i, clue: "純運動支，鑽入小魚際間隙伴深掌弓橫越掌深層（Be Specific 必考）。" },
        { match: /^recurrent branch of median nerve/i, clue: "出腕管後立刻急轉回頭進入大魚際肌群，貼有 Be Specific 黃牌警告！" }
      ]
    },
    {
      region: "back_ul",
      regionLabel: "背部與上肢",
      title: "手部骨間肌雙胞胎：背側骨間肌（DAB）vs. 掌側骨間肌（PAD）",
      summary: "口訣 DAB（背外展）vs. PAD（掌內收）：Dorsal interosseous 呈雙羽狀、從手背直接可見且以第一背側骨間肌（虎口）最肥厚；Palmar interosseous 呈單羽狀、深藏掌面僅附單一掌骨。",
      slots: [
        { match: /^first dorsal interosseous/i, region: "back_ul", clue: "虎口最肥厚顯眼的雙羽狀肌，橈動脈穿過其兩頭之間鑽入手掌深層。" },
        { match: /^dorsal interosseous/i, region: "back_ul", clue: "手背視野直接填滿相鄰掌骨縫的雙羽狀肌（外展 DAB，尺神經深枝支配）。" },
        { match: /^first palmar interosseous/i, region: "back_ul", clue: "掌側深層單羽狀小肌，負責內收手指靠向中指（PAD）。" }
      ]
    },
    {
      region: "back_ul",
      regionLabel: "背部與上肢",
      title: "肩鎖與鎖骨韌帶組：圓錐韌帶 vs. 斜方韌帶 vs. 肩胛上橫韌帶 vs. 鎖骨間韌帶",
      summary: "Conoid ligament 已經 3 度考出！在喙鎖韌帶內後側呈倒圓錐形（斜方韌帶在外前側）；Superior transverse scapular lig. 架於肩胛切跡上（動脈上、神經下）；Interclavicular lig. 跨胸骨切跡連左右鎖骨。",
      slots: [
        { match: /^conoid ligament/i, clue: "喙鎖韌帶偏後內側呈倒圓錐部（Be Specific 3 度必考，與外前側斜方韌帶區分）。" },
        { match: /^trapezoid ligament/i, clue: "喙鎖韌帶偏前外側較寬扁平部，與內後側圓錐韌帶並排穩定肩鎖關節。" },
        { match: /^superior transverse scapular ligament/i, clue: "橫跨肩胛切跡化為骨纖維孔：肩胛上動脈走其上方、肩胛上神經鑽其下方。" },
        { match: /^interclavicular ligament/i, clue: "橫跨胸骨柄頸靜脈切跡上方，直接連接左右鎖骨胸骨端。" }
      ]
    },

    // ---------- 下肢 ----------
    {
      region: "ll",
      regionLabel: "下肢",
      title: "大腿內收肌群三胞胎：內收長肌 vs. 內收短肌 vs. 內收大肌（膕繩肌部）",
      summary: "層次與閉孔神經夾心餅乾！最淺層圍股三角內界＝Adductor longus；夾在閉孔神經前後枝中間（三明治）＝Adductor brevis；最深層後部止於內收肌結節、由坐骨神經支配＝Adductor magnus (hamstring part)。",
      slots: [
        { match: /^adductor longus/i, clue: "內收肌群最淺層（與恥骨肌並排），構成股三角內側界，閉孔神經前枝在其深面。" },
        { match: /^adductor brevis/i, clue: "位居中間層，經典地標是「閉孔神經前枝走前面、後枝走後面」夾成三明治！" },
        { match: /adductor magnus.*hamstring|hamstring part of adductor magnus/i, clue: "內收大肌後部垂直直下止於內收肌結節，坐骨神經脛部支配（Be Specific 必考）。" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "小腿後深層三巨頭（Tom, Dick, Harry）：脛後肌 vs. 屈趾長肌 vs. 屈踇長肌",
      summary: "千萬別被大趾位置騙了！在小腿中段「反差定位」：最正中深貼骨間膜＝Tibialis posterior；靠內側脛骨背面＝FDL；最靠外側腓骨背面反而是管大趾的 FHL！到內踝後方才交錯成 Tom-Dick-Harry。",
      slots: [
        { match: /^tibialis posterior/i, clue: "小腿後深層最正中、緊貼骨間膜，到內踝後方排第 1（Tom），最強足內翻肌。" },
        { match: /(tendon of )?flexor digitorum longus/i, clue: "起自內側脛骨背面，在踝部表面跨過脛後肌（Dick），足底分四腱至第 2–5 趾。" },
        { match: /^flexor hallucis longus/i, clue: "反直覺起自外側「腓骨背面」（Harry），橫切面緊貼腓骨後方與比目魚肌前面！" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "小腿神經雙胞胎：深腓神經 vs. 淺腓神經",
      summary: "腔室與足背分布一目了然：Deep fibular n. 埋在「前腔室」緊貼脛前動脈、只管第 1–2 趾蹼皮膚；Superficial fibular n. 走「外側腔室」腓骨肌間、於下 1/3 穿破深筋膜管大部分足背感覺。",
      slots: [
        { match: /^deep fibular nerve|^deep peroneal nerve/i, clue: "深埋小腿前腔室伴行脛前動脈，支配足背屈伸肌與第 1、2 趾間蹼皮膚。" },
        { match: /^superficial fibular nerve|^superficial peroneal nerve/i, clue: "走於小腿外側腔室腓骨長短肌間，下 1/3 穿出深筋膜支配絕大部分足背皮膚。" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "髖關節囊韌帶雙胞胎：髂股韌帶 vs. 恥股韌帶",
      summary: "正面雙兄弟秒分：正前方最粗壯呈倒 Y 字形、防過度伸展＝Iliofemoral ligament；前內下方連自恥骨上支與閉孔嵴、防過度外展＝Pubofemoral ligament。",
      slots: [
        { match: /^iliofemoral ligament/i, clue: "全身最強韌帶，呈倒 Y 形起自髂前下棘止於轉子間線，防止髖過度伸展。" },
        { match: /^pubofemoral ligament/i, clue: "位於髖關節前內下方（連向恥骨），呈三角形增強下前囊以防過度外展。" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "膝關節後方韌帶對照：後十字韌帶 vs. 膕斜韌帶",
      summary: "分清「關節囊內」與「關節囊外後壁」：Posterior cruciate ligament（PCL，3 度登場）藏在髁間窩後緣防脛骨後移；Oblique popliteal ligament 則是關節囊背面外層由半膜肌肌腱向外上方反折的斜白帶。",
      slots: [
        { match: /^posterior cruciate ligament/i, clue: "位於關節腔內髁間窩最偏後方（緊鄰膕血管前方），3 度考出必背！" },
        { match: /^anterior cruciate ligament/i, clue: "位於髁間窩偏前外側，防止脛骨向前移位。" },
        { match: /^oblique popliteal ligament/i, clue: "膝後關節囊外表面，由內側半膜肌肌腱向外上方展開強化的斜行厚白帶。" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "足背動脈終末雙分流：足底深動脈 vs. 足弓狀動脈",
      summary: "順著足背動脈往前追到第 1、2 蹠骨基部：垂直向下「鑽入深層骨間肌」進入足底接足底弓＝Deep plantar artery；留在「足背表面」橫向外側跨第 2–4 蹠骨基部＝Arcuate artery。",
      slots: [
        { match: /^deep plantar artery/i, clue: "於第 1、2 蹠骨近端間隙急轉垂直鑽入足底，與外側足底動脈吻合形成足底弓。" },
        { match: /^arcuate artery/i, clue: "在足背表面向外側呈弓形橫跨第 2–4 蹠骨基部，發出背側蹠動脈。" }
      ]
    },
    {
      region: "ll",
      regionLabel: "下肢",
      title: "足部骨間肌與蚓狀肌對照：足背側骨間肌 vs. 足底蚓狀肌",
      summary: "足部深層必分層次：Lumbrical muscle 位於足底「第二層」，像蚯蚓直接長在屈趾長肌（FDL）分叉肌腱夾縫間；Dorsal interosseous 位於最深「第四層」蹠骨縫隙，呈雙羽狀以第 2 趾為軸外展（DAB）。",
      slots: [
        { match: /^dorsal interosseous/i, region: "ll", clue: "足底第四層／足背填滿蹠骨縫隙的雙羽狀肌，以第 2 趾為中軸執行外展（Be Specific）。" },
        { match: /^first dorsal interosseous/i, region: "ll", clue: "填滿第 1、2 蹠骨間隙，足底深動脈穿過其兩頭之間鑽入足底。" },
        { match: /^lumbrical/i, region: "ll", clue: "足底第二層無骨性起點的小細肌，直接長在 FDL 分叉肌腱之間。" }
      ]
    },

    // ---------- 神經與腦部 ----------
    {
      region: "neuro",
      regionLabel: "神經與腦部",
      title: "脊髓表面縱走血管雙胞胎：脊髓前動脈 vs. 脊髓後動脈",
      summary: "數量與位置一秒定勝負：Anterior spinal artery 是「單條、較粗且筆直」走在前面深裂溝正中央；Posterior spinal artery 則是「左右成對、較細且迂迴」走在背面背根絲附著線旁。",
      slots: [
        { match: /^anterior spinal artery/i, clue: "單條主幹筆直沿脊髓前正中裂下行，供應脊髓前 2/3 血流。" },
        { match: /^posterior spinal artery/i, clue: "左右成對較細迂迴，緊貼脊髓背面背根絲（後外側溝）下行，供應背柱血流。" }
      ]
    },
    {
      region: "neuro",
      regionLabel: "神經與腦部",
      title: "腦底動脈環（Circle of Willis）三連星：前交通 vs. 後交通 vs. 大腦後動脈",
      summary: "認準視交叉與基底動脈頂端：視交叉正前方極短橫橋＝Anterior communicating a.；腳間池兩側前後細橋接 ICA 與 PCA＝Posterior communicating a.；基底動脈頂端終末分叉繞中腦＝Posterior cerebral a.。",
      slots: [
        { match: /^anterior communicating artery/i, clue: "極短橫向交通枝，位於視交叉正前方連接左右大腦前動脈（動脈瘤最常見處）。" },
        { match: /^posterior communicating artery/i, clue: "左右成對前後細枝，於腦底連接內頸動脈與大腦後動脈（動脈瘤易壓迫 CN III）。" },
        { match: /^posterior cerebral artery/i, clue: "基底動脈頂端終末雙分叉，繞大腦腳往枕葉，動眼神經恰夾於 PCA 與 SCA 之間。" }
      ]
    },
    {
      region: "neuro",
      regionLabel: "神經與腦部",
      title: "脊髓周邊三胞胎：脊神經前根 vs. 脊神經節（DRG）vs. 齒狀韌帶",
      summary: "把硬脊膜剪開看脊髓側緣：從腹外側發出、細長無膨大＝Ventral root（純運動）；背根在椎間孔處圓潤紡錘膨大＝Spinal ganglion（DRG）；介於前後根之間扁平三角形白膜錨定硬膜＝Denticulate ligament。",
      slots: [
        { match: /^ventral root/i, clue: "脊髓腹外側發出的純運動神經根，不含神經節膨大。" },
        { match: /^spinal ganglion|^dorsal root ganglion/i, clue: "位於背根椎間孔處的紡錘膨大，內含假單極感覺神經元本體。" },
        { match: /^denticulate ligament/i, clue: "軟脊膜特化的 21 對鋸齒狀三角薄膜，將脊髓懸吊固定於硬脊膜內面。" }
      ]
    },
    {
      region: "neuro",
      regionLabel: "神經與腦部",
      title: "中腦頂蓋背面雙胞胎：松果體 vs. 下丘（與上丘）",
      summary: "口訣「單顆松果坐最頂、上視下聽成雙對」：Pineal gland 是高踞兩顆上丘正上方的單一正中松果小體；Inferior colliculus 是最靠近下方菱形窩與滑車神經出口的成對聽覺圓丘。",
      slots: [
        { match: /^pineal gland/i, clue: "單顆坐落於正中線兩顆上丘正上方凹槽，屬上丘腦，分泌褪黑激素。" },
        { match: /^superior colliculus/i, clue: "中腦背面較上方一對圓丘，負責視覺反射與眼球掃視協調。" },
        { match: /^inferior colliculus/i, clue: "中腦背面較下方一對圓丘，緊鄰滑車神經出口正上方，負責聽覺中繼與定位。" }
      ]
    },
    {
      region: "neuro",
      regionLabel: "神經與腦部",
      title: "大腦切面深層定位三巨頭：側腦室前角 vs. 尾狀核頭 vs. 內囊",
      summary: "冠狀與水平切面連動記憶：胼胝體下方蝴蝶翅無脈絡叢空腔＝Lateral ventricle, anterior horn；向其外側壁圓隆凸出的灰質＝Caudate nucleus (head)；夾在內側尾狀核/丘腦與外側豆狀核之間的 V 形寬白質＝Internal capsule。",
      slots: [
        { match: /^lateral ventricle.*anterior horn|^anterior horn of lateral ventricle/i, clue: "透明中隔兩側蝴蝶翅空腔，不含脈絡叢，現場標註 Name of space & Be Specific！" },
        { match: /^caudate nucleus/i, clue: "向側腦室前角外側壁明顯凸出的梨形灰質頭，位於內囊前肢內側。" },
        { match: /^internal capsule/i, clue: "夾在內側尾狀核／丘腦與外側豆狀核之間的迴力鏢（V 形）寬闊白質通道。" }
      ]
    }
  ];

  function findBestCardForSlot(slot, usedIds) {
    var matches = cards.filter(function (c) {
      if (usedIds[c.id]) return false;
      if (slot.region && c.region !== slot.region) return false;
      if (slot.match.test(cleanText(c.ans))) return true;
      if (Array.isArray(c.accepts)) {
        for (var i = 0; i < c.accepts.length; i++) {
          if (slot.match.test(cleanText(c.accepts[i]))) return true;
        }
      }
      return false;
    });
    if (!matches.length) return null;
    // 優先挑有照片、且較新或具 Be Specific 提醒的代表題卡
    matches.sort(function (a, b) {
      var sa = (firstImg(a) ? 10 : 0) + (hasBeSpecificFlag(a) ? 4 : 0) + (cleanText(a.dispute) ? 2 : 0);
      var sb = (firstImg(b) ? 10 : 0) + (hasBeSpecificFlag(b) ? 4 : 0) + (cleanText(b.dispute) ? 2 : 0);
      return sb - sa;
    });
    return matches[0];
  }

  var pkGroups = [];
  PK_TEMPLATES.forEach(function (tpl) {
    var usedIds = {};
    var items = [];
    tpl.slots.forEach(function (slot) {
      var card = findBestCardForSlot(slot, usedIds);
      if (card) {
        usedIds[card.id] = true;
        items.push({
          cardId: card.id,
          img: firstImg(card),
          examLabel: card.examLabel || card.examId,
          qNum: card.qNum,
          label: card.ans,
          en: card.ans,
          zh: card.zh || "",
          clue: slot.clue
        });
      }
    });
    if (items.length >= 2) {
      pkGroups.push({
        region: tpl.region,
        regionLabel: tpl.regionLabel,
        title: tpl.title,
        summary: tpl.summary,
        items: items
      });
    }
  });

  window.MUST_KNOW = mustKnow;
  window.DISPUTE_RULES = disputeRules;
  window.PK_GROUPS = pkGroups;
})();
