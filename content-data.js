// Starfall / 1930s Vintage Story, Skins, Shop Bundles & 108 Achievements Data
window.StarfallContent = (() => {
  "use strict";

  const STORY_ARC = {
    title: "星塵大冒險：失落的黃金發條",
    subtitle: "1930s 劇院十章主線劇情",
    summary: "緋紅機械辛迪加的龍蝦艦長劫走了維繫六大空域運轉的「黃金大擺錘」，王牌飛行中隊將橫跨十個主題篇章，逐一擊破魔頭、奪回發條齒輪並讓天空時鐘重啟！",
  };

  const STORY_CHAPTERS = [
    {
      id: 1, ep: "EPISODE I", title: "晨曦港警報",
      theme: "序幕：黃金發條失竊，初戰緋紅先鋒",
      sfx: "CLANG!", islandIcon: "harbor", islandColor: "#e69c2e",
      zone: 0, bossKind: 0, waves: 4, waveOffset: 0,
      clearPoints: 350, clearStars: 80,
      intro: [
        { speaker: "整備長 巴尼", role: "軌道港指揮官", text: "緊急廣播！緋紅龍蝦艦長剛搶走了天鐘心臟「黃金大擺錘」，整個晨曦港的吊臂都停擺了！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "別慌，老夥伴！螺旋槳轉起來、用我們的子彈把對面彈雨直接劈開，先把第一顆齒輪搶回來！" },
      ],
      outro: [
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "緋紅殲星已經冒煙撤退，第一枚黃金發條回收完成！" },
        { speaker: "整備長 巴尼", role: "軌道港指揮官", text: "干擾訊號一路指往極北的極光冰原，加滿燃料立刻追擊！" },
      ],
    },
    {
      id: 2, ep: "EPISODE II", title: "極光冰峽追擊",
      theme: "冰雪迷霧中的發條線索",
      sfx: "WHOOSH!", islandIcon: "ice", islandColor: "#63b3d1",
      zone: 1, bossKind: 1, waves: 4, waveOffset: 3,
      clearPoints: 450, clearStars: 100,
      intro: [
        { speaker: "領航員 黛西", role: "極地偵察手", text: "前方的冰峽捲起紫色漩渦！紫渦風暴把冰山改造成發條渦輪，彈幕會像唱片一樣旋轉擴散。" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "越轉越熱鬧不是嗎？踩進它的螺旋缺口裡消彈疊連段，一口氣衝過去！" },
      ],
      outro: [
        { speaker: "領航員 黛西", role: "極地偵察手", text: "渦輪核心停轉了！我們在冰縫裡找到龍蝦艦隊留下的沙漠航線圖。" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "從冰窖飛進大烤爐——下一站，赤砂荒星！" },
      ],
    },
    {
      id: 3, ep: "EPISODE III", title: "赤砂峽谷伏擊",
      theme: "沙漠俯衝中隊的包圍網",
      sfx: "SWOOSH!", islandIcon: "canyon", islandColor: "#d9783b",
      zone: 2, bossKind: 2, waves: 4, waveOffset: 6,
      clearPoints: 550, clearStars: 120,
      intro: [
        { speaker: "沙丘哨兵", role: "峽谷領路人", text: "小心頭頂！蒼藍突擊艦正藏在沙塵暴後面，它的俯衝編隊專挑走神的人撞！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "看我把它的尖嘴躲開，再用超載光柱教這隻鐵老鷹怎麼寫字！" },
      ],
      outro: [
        { speaker: "沙丘哨兵", role: "峽谷領路人", text: "蒼藍航艦墜進沙堆了！你們真的打開了通往地熱火山的密道！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "感覺主翼都曬熱了，該去熔火裂谷透透氣啦。" },
      ],
    },
    {
      id: 4, ep: "EPISODE IV", title: "熔火鍛爐的陰謀",
      theme: "火山地熱驅動的結晶兵器",
      sfx: "CRACK!", islandIcon: "volcano", islandColor: "#c93b2b",
      zone: 3, bossKind: 3, waves: 5, waveOffset: 9,
      clearPoints: 680, clearStars: 140,
      intro: [
        { speaker: "機械師 奧托", role: "武器專家", text: "辛迪加居然把熔岩熱能灌進稜鏡結晶裡！稜鏡裁決的子彈會反彈跳躍，千萬別被角落夾擊！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "結晶再硬也怕正面對決，把擋路的菱形彈全打碎當成火力燃料！" },
      ],
      outro: [
        { speaker: "機械師 奧托", role: "武器專家", text: "熔爐壓力卸除了！我截獲密電——艦隊把發條主軸運去永夜風暴海的深水燈塔！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "披上雨衣、點亮頭燈，往暴雨海上出發！" },
      ],
    },
    {
      id: 5, ep: "EPISODE V", title: "風暴海上的重力燈塔",
      theme: "黑夜狂浪裡的重力要塞",
      sfx: "RUMBLE!", islandIcon: "storm", islandColor: "#5a769e",
      zone: 4, bossKind: 4, waves: 5, waveOffset: 12,
      clearPoints: 800, clearStars: 160,
      intro: [
        { speaker: "海港燈塔長", role: "風暴觀測員", text: "狂浪裡浮起一顆獨眼鐵球！引力深淵會丟出重力井把戰機往彈堆裡吸，務必穩住航向！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "吸力再強也拉不住老派雙翼機的馬力，看我貼著重力圈邊緣華麗穿梭！" },
      ],
      outro: [
        { speaker: "海港燈塔長", role: "風暴觀測員", text: "獨眼要塞沉入海底，暴雨散開了！可遠方的地底傳來奇怪的菌傘孢子發條聲……" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "原來真正的秘密工坊，藏在噬星活核的地底鐘錶室！" },
      ],
    },
    {
      id: 6, ep: "EPISODE VI", title: "菌傘地心的秘密工坊",
      theme: "異星鐘錶密室與獵艦護衛",
      sfx: "TICK-TOCK!", islandIcon: "clock", islandColor: "#8b6cc9",
      zone: 5, bossKind: 5, waves: 5, waveOffset: 16,
      clearPoints: 950, clearStars: 185,
      intro: [
        { speaker: "黃昏獵艦長", role: "辛迪加護衛長", text: "竟敢闖進大鐘錶匠的蘑菇密室！嚐嚐我的雙肩追蹤飛彈與交叉火網！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "飛彈雖然會轉彎，但把它們在半空直接消掉，就能幫我瞬間灌滿 Overdrive！" },
      ],
      outro: [
        { speaker: "整備長 巴尼", role: "軌道港指揮官", text: "太棒了，我們奪回了一半發條組件！但壞消息是——龍蝦艦長帶著剩餘機群殺回晨曦軌道港了！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "想抄我家後門？全隊掉頭，迎戰港灣逆襲！" },
      ],
    },
    {
      id: 7, ep: "EPISODE VII", title: "港灣逆襲・雙倍火力",
      theme: "重返軌道港奪回外環齒輪",
      sfx: "BANG!", islandIcon: "harbor", islandColor: "#eab43d",
      zone: 0, bossKind: 0, waves: 5, waveOffset: 20,
      clearPoints: 1100, clearStars: 210,
      intro: [
        { speaker: "龍蝦艦長", role: "辛迪加首腦", text: "哼哼哼！我把五管黃銅背砲全面翻新加壓了，這次看你怎麼攔得住！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "換湯不換藥！對準發亮的砲門連攔三發雙環彈，照樣讓你的背砲啞火！" },
      ],
      outro: [
        { speaker: "龍蝦艦長", role: "辛迪加首腦", text: "可惡……這傢伙的槍法怎麼越來越準！撤退到極光核心，啟動鏡像防線！" },
        { speaker: "領航員 黛西", role: "極地偵察手", text: "外環齒輪已歸位，追上去就能徹底瓦解它們的防線！" },
      ],
    },
    {
      id: 8, ep: "EPISODE VIII", title: "冰原風暴・稜鏡審判",
      theme: "極地幻象與折射彈幕考驗",
      sfx: "ZAP!", islandIcon: "ice", islandColor: "#5fa89b",
      zone: 1, bossKind: 3, waves: 5, waveOffset: 24,
      clearPoints: 1250, clearStars: 240,
      intro: [
        { speaker: "領航員 黛西", role: "極地偵察手", text: "極光把菱鏡裁決的能量放大了！整個冰原天空都被切分出閃亮彈道！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "別被花俏的反光嚇到，預警線亮起時先拉開距離、再反向清彈就對了！" },
      ],
      outro: [
        { speaker: "機械師 奧托", role: "武器專家", text: "結晶核心碎裂！大擺錘的最後兩道鎖已經打開，只剩下火山深處的主陣地！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "最後兩步——準備衝進熔岩風暴！" },
      ],
    },
    {
      id: 9, ep: "EPISODE IX", title: "火山決戰・深淵引潮",
      theme: "跨越熔岩防線直搗總部",
      sfx: "BOOM!", islandIcon: "volcano", islandColor: "#b8442a",
      zone: 3, bossKind: 4, waves: 5, waveOffset: 29,
      clearPoints: 1400, clearStars: 280,
      intro: [
        { speaker: "機械師 奧托", role: "武器專家", text: "引力深淵在火山口張開了超大磁場！外加護盾衛與弧光獵手全數出動！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "把炸彈留給最擠的那一波，超載光柱留給獨眼巨球——決戰前哨，絕不手軟！" },
      ],
      outro: [
        { speaker: "整備長 巴尼", role: "軌道港指揮官", text: "火山防線徹底崩潰！前方就是黃金大擺錘所在的最終核心——全體準備最後總攻！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "收到！主翼滿載、發條拉滿，最後一戰把大擺錘親手搶回來！" },
      ],
    },
    {
      id: 10, ep: "EPISODE X", title: "終幕・黃金發條大對決",
      theme: "噬星活核最終決戰，迎回大擺錘！",
      sfx: "KABOOM!", islandIcon: "clock", islandColor: "#d4931d",
      zone: 5, bossKind: 5, waves: 5, waveOffset: 35,
      clearPoints: 1800, clearStars: 360,
      intro: [
        { speaker: "龍蝦艦長", role: "辛迪加首腦", text: "這就是最後一戰了！見識一下結合所有發條與重型火箭的終極黃昏獵艦吧！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "聽見爵士樂的終章銅管了嗎？今天就讓黃金大擺錘重回晨曦軌道港！" },
      ],
      outro: [
        { speaker: "整備長 巴尼", role: "軌道港指揮官", text: "黃金大擺錘重新擺動了！六座空域的天空時鐘再度響起清脆的報時聲！" },
        { speaker: "王牌飛行員", role: "第一中隊隊長", text: "完美收工！劇院掌聲響起，不過——真正的空中傳奇，無盡挑戰模式裡隨時歡迎再來破紀錄！" },
      ],
    },
  ];

  const STORY_STAR_CHESTS = [
    { id: "chest_6",  stars: 6,  points: 400,  dust: 150, label: "青銅發條箱" },
    { id: "chest_15", stars: 15, points: 800,  dust: 300, label: "白銀發條箱" },
    { id: "chest_24", stars: 24, points: 1500, dust: 500, label: "黃金發條箱" },
    { id: "chest_30", stars: 30, points: 3000, dust: 1000, label: "皇家大擺錘箱" },
  ];

  const PILOT_PROFILES = {
    vanguard: {
      id: "vanguard", pilotName: "艾克 Ace", rarity: "A", element: "疾風", elColor: "#5fa89b",
      title: "天空新星", portrait: "ace",
      gunName: "發條速射砲",
      stuntName: "旋風烈焰",
      stuntDesc: "鬆手吸收粉紅子彈後，放出 3 枚追蹤火焰彈反擊",
      ultName: "全屏發條大爆破",
      ultDesc: "短暫無敵並清空全場敵彈、轟炸全螢幕敵機",
      passive: "吸粉充能速度 +15%",
    },
    vulcan: {
      id: "vulcan", pilotName: "查理 Charlie", rarity: "A", element: "烈陽", elColor: "#d96b38",
      title: "棒球頑童", portrait: "charlie",
      gunName: "快球連發砲",
      stuntName: "幽靈飛盤",
      stuntDesc: "吸收粉紅子彈後投出穿透彈跳幽靈飛盤",
      ultName: "汪汪幽靈衝鋒",
      ultDesc: "召喚 8 隻幽靈衝鋒犬橫掃戰場並淨空彈幕",
      passive: "飛盤穿透傷害提升",
    },
    spreader: {
      id: "spreader", pilotName: "黛西 Daisy", rarity: "A", element: "寒霜", elColor: "#5aa7c9",
      title: "極地領航兔", portrait: "daisy",
      gunName: "冰晶寬幅散彈",
      stuntName: "霜星扇射",
      stuntDesc: "吸收粉紅子彈後展開 7 發扇形穿透冰晶射擊",
      ultName: "極光寒霜風暴",
      ultDesc: "凍結清彈並降下 24 發廣域冰晶齊射",
      passive: "散彈覆蓋範圍擴大",
    },
    piercer: {
      id: "piercer", pilotName: "亞梅莉亞 Amelia", rarity: "A", element: "雷鳴", elColor: "#8b6cc9",
      title: "王牌獵王家", portrait: "amelia",
      gunName: "雷鳴貫穿主砲",
      stuntName: "剃刀雷射",
      stuntDesc: "吸收粉紅子彈後劈出高傷貫穿電漿光束",
      ultName: "天雷超載光柱",
      ultDesc: "持續釋放加寬雷射光柱蒸發魔王與彈幕",
      passive: "對魔王傷害 +15%",
    },
    hunter: {
      id: "hunter", pilotName: "喬伊 Joey", rarity: "S", element: "烈陽", elColor: "#e69c2e",
      title: "金鑽機械師", portrait: "joey",
      gunName: "廣域散射＋追蹤砲",
      stuntName: "穿甲三段鑽",
      stuntDesc: "吸收粉紅子彈發射高速貫穿巨鑽擊碎陣線",
      ultName: "鑽機穿甲突擊",
      ultDesc: "無敵鑽擊護體清彈並噴發 6 枚穿透鑽頭",
      passive: "【S 級被動】每吸 3 顆粉彈齊發雙追蹤小鑽頭",
    },
    aegis: {
      id: "aegis", pilotName: "艾爾莎 Elsa", rarity: "S", element: "寒霜", elColor: "#e05a8d",
      title: "星冠女皇", portrait: "elsa",
      gunName: "星光高密機砲",
      stuntName: "狂熱穿透彈幕",
      stuntDesc: "吸收粉紅子彈開啟 2.5 秒狂熱穿透連射",
      ultName: "雙焰機槍狂掃",
      ultDesc: "召喚雙側重機槍連續掃射 4.2 秒並消彈壓制",
      passive: "【S 級被動】每吸 4 顆粉彈展開雙交叉副彈道",
    },
  };

  const SKINS = [
    {
      id: "classic", name: "經典復古白", tier: "default", costPoints: 0, priceNT: 0,
      desc: "1930 年代手繪原版奶油象牙塗裝",
      tint: null, tintAlpha: 0, mono: false, wakeColor: null, bulletColor: null, aura: null,
    },
    {
      id: "jazz_blue", name: "爵士夜藍", tier: "points", costPoints: 400, priceNT: 0,
      desc: "午夜藍調俱樂部塗裝，散發冷靜紳士氣息",
      tint: "#2f5785", tintAlpha: 0.38, mono: false, wakeColor: "rgba(95, 168, 210, 0.72)", bulletColor: "#78bce0", aura: null,
    },
    {
      id: "caramel", name: "奶油焦糖", tier: "points", costPoints: 600, priceNT: 0,
      desc: "暖烘烘太妃糖色調與香草奶油尾跡",
      tint: "#d98236", tintAlpha: 0.36, mono: false, wakeColor: "rgba(234, 180, 95, 0.75)", bulletColor: "#f0be67", aura: null,
    },
    {
      id: "noir_mono", name: "默片黑白", tier: "points", costPoints: 800, priceNT: 0,
      desc: "向 1928 年蒸汽船威利致敬的經典銀鹽黑白膠片",
      tint: "#dcd4c0", tintAlpha: 0.16, mono: true, wakeColor: "rgba(235, 226, 204, 0.72)", bulletColor: "#ece4cf", aura: null,
    },
    {
      id: "mint_soda", name: "薄荷蘇打", tier: "points", costPoints: 1000, priceNT: 0,
      desc: "清涼汽水鋪風格塗裝，飛起來特別輕快",
      tint: "#58b89d", tintAlpha: 0.36, mono: false, wakeColor: "rgba(116, 206, 178, 0.75)", bulletColor: "#89dec4", aura: null,
    },
    {
      id: "copper_steam", name: "紅銅蒸汽", tier: "points", costPoints: 1400, priceNT: 0,
      desc: "手工敲打紅銅鍋爐塗裝，帶一點工業火藥味",
      tint: "#b84e30", tintAlpha: 0.40, mono: false, wakeColor: "rgba(217, 118, 72, 0.75)", bulletColor: "#ea9462", aura: null,
    },
    {
      id: "emerald_ace", name: "皇家墨綠", tier: "points", costPoints: 1800, priceNT: 0,
      desc: "老牌飛行俱樂部深綠徽章塗裝",
      tint: "#3e7854", tintAlpha: 0.42, mono: false, wakeColor: "rgba(114, 184, 134, 0.75)", bulletColor: "#8ed49f", aura: null,
    },
    {
      id: "gilded_sovereign", name: "黃金大亨雙翼機", tier: "premium", costPoints: 0, priceNT: 150,
      desc: "【尊榮特效】金箔機身＋旋轉鑽石星芒光環與金粉尾跡",
      tint: "#eab43d", tintAlpha: 0.46, mono: false, wakeColor: "rgba(246, 202, 74, 0.85)", bulletColor: "#ffd866", aura: "gold_sparkle",
    },
    {
      id: "ruby_marquee", name: "紅寶石戲院王牌", tier: "premium", costPoints: 0, priceNT: 220,
      desc: "【尊榮特效】絲絨深紅機身＋戲院跑馬燈光輪＋紅寶石星瓣",
      tint: "#c9322c", tintAlpha: 0.46, mono: false, wakeColor: "rgba(225, 86, 72, 0.85)", bulletColor: "#f07c70", aura: "ruby_halo",
    },
    {
      id: "brass_virtuoso", name: "爵士傳奇燕尾服", tier: "premium", costPoints: 0, priceNT: 290,
      desc: "【尊榮特效】鎏金象牙燕尾涂裝＋機翼飄舞跳動爵士音符 ♪♫",
      tint: "#d8be7e", tintAlpha: 0.34, mono: false, wakeColor: "rgba(238, 212, 138, 0.85)", bulletColor: "#f7e3a1", aura: "jazz_notes",
    },
    {
      id: "clockwork_empress", name: "星辰發條女皇", tier: "premium", costPoints: 0, priceNT: 390,
      desc: "【至高傳奇】玫瑰金琺瑯機身＋轉動黃金發條齒輪陣＋霓彩彩帶",
      tint: "#cf7d8f", tintAlpha: 0.42, mono: false, wakeColor: "rgba(236, 178, 198, 0.85)", bulletColor: "#f6c9d8", aura: "clockwork_aurora",
    },
  ];

  const SHOP_BUNDLES = [
    {
      id: "starter_gift", name: "新手起飛免費禮", kind: "free_once", priceNT: 0, costStars: 0,
      tag: "免費一次", desc: "贈送 500 積分 ＋ 200 星塵，新手馬上換造型！",
      grantPoints: 500, grantStars: 200, grantSkins: [],
    },
    {
      id: "daily_gift", name: "每日劇院簽到禮", kind: "daily", priceNT: 0, costStars: 0,
      tag: "每日免費", desc: "每天領取 250 積分 ＋ 100 星塵，常來逛逛吧！",
      grantPoints: 250, grantStars: 100, grantSkins: [],
    },
    {
      id: "ace_starter_pack", name: "王牌入門超值包", kind: "paid", priceNT: 90, costStars: 0,
      tag: "首儲推薦", desc: "解鎖「紅銅蒸汽」＋ 2,500 積分 ＋ 600 星塵",
      grantPoints: 2500, grantStars: 600, grantSkins: ["copper_steam"],
    },
    {
      id: "bigband_deluxe_pack", name: "大樂隊雙尊榮禮包", kind: "paid", priceNT: 330, costStars: 0,
      tag: "省 30%", desc: "「黃金大亨雙翼機」＋「紅寶石戲院王牌」＋ 5,000 積分 ＋ 1,200 星塵",
      grantPoints: 5000, grantStars: 1200, grantSkins: ["gilded_sovereign", "ruby_marquee"],
    },
    {
      id: "grand_collector_vault", name: "史詩典藏全制霸禮盒", kind: "paid", priceNT: 690, costStars: 0,
      tag: "省 40%", desc: "一口氣帶走全部 4 款尊榮課金皮膚 ＋ 12,000 積分 ＋ 3,000 星塵",
      grantPoints: 12000, grantStars: 3000, grantSkins: ["gilded_sovereign", "ruby_marquee", "brass_virtuoso", "clockwork_empress"],
    },
    {
      id: "dust_to_points", name: "星塵換積分補給袋", kind: "stars", priceNT: 0, costStars: 400,
      tag: "星塵兌換", desc: "花費 400 星塵，立刻兌換 1,000 遊戲積分（可重複）",
      grantPoints: 1000, grantStars: 0, grantSkins: [],
    },
  ];

  const ACHIEVEMENT_CATS = [
    { id: "all", name: "全部" },
    { id: "combat", name: "戰鬥" },
    { id: "cancel", name: "消彈" },
    { id: "story", name: "劇情" },
    { id: "challenge", name: "挑戰" },
    { id: "collection", name: "收藏" },
    { id: "feats", name: "特技" },
  ];
  // 108 成就系統（保留原本 12 個經典 ID，並完整擴充至 108 項真實可解鎖成就）
  const ACHIEVEMENTS = [
    // ── 戰鬥 Combat (20) ──
    { id: "first_blood",  cat: "combat", name: "首殺",       pts: 50,  desc: "首次擊落一隻敵機" },
    { id: "boss_slayer",  cat: "combat", name: "屠王者",     pts: 100, desc: "首次擊破一名魔王" },
    { id: "score_10k",    cat: "combat", name: "萬分射手",   pts: 80,  desc: "單局累積 10,000 分" },
    { id: "kill_25",      cat: "combat", name: "熱身空戰",   pts: 50,  desc: "累計擊落 25 隻敵機" },
    { id: "kill_100",     cat: "combat", name: "百敵獵手",   pts: 80,  desc: "累計擊落 100 隻敵機" },
    { id: "kill_500",     cat: "combat", name: "空中掃蕩王", pts: 120, desc: "累計擊落 500 隻敵機" },
    { id: "kill_1500",    cat: "combat", name: "千機斬將軍", pts: 200, desc: "累計擊落 1,500 隻敵機" },
    { id: "kill_5000",    cat: "combat", name: "天際清道夫", pts: 350, desc: "累計擊落 5,000 隻敵機" },
    { id: "boss_5",       cat: "combat", name: "王牌獵王手", pts: 120, desc: "累計擊破 5 名魔王" },
    { id: "boss_15",      cat: "combat", name: "巨艦粉碎機", pts: 180, desc: "累計擊破 15 名魔王" },
    { id: "boss_40",      cat: "combat", name: "傳奇屠龍者", pts: 300, desc: "累計擊破 40 名魔王" },
    { id: "grunt_50",     cat: "combat", name: "紅蝠剋星",   pts: 70,  desc: "累計擊落 50 隻突擊兵" },
    { id: "zigzag_40",    cat: "combat", name: "抓不住我",   pts: 80,  desc: "累計擊落 40 隻之字機" },
    { id: "shooter_30",   cat: "combat", name: "炮手消音器", pts: 90,  desc: "累計擊落 30 隻節拍射手" },
    { id: "tank_20",      cat: "combat", name: "重甲穿甲彈", pts: 100, desc: "累計擊破 20 隻重甲艇" },
    { id: "diver_25",     cat: "combat", name: "防空截擊",   pts: 90,  desc: "累計擊落 25 隻俯衝兵" },
    { id: "splitter_20",  cat: "combat", name: "細胞分離術", pts: 100, desc: "累計擊破 20 隻分裂者" },
    { id: "fanwing_20",   cat: "combat", name: "折翼專家",   pts: 110, desc: "累計擊破 20 隻扇射翼" },
    { id: "skimmer_15",   cat: "combat", name: "攔截掃掠機", pts: 110, desc: "累計擊落 15 隻掃掠機" },
    { id: "warden_10",    cat: "combat", name: "破盾大師",   pts: 140, desc: "累計擊破 10 隻護盾衛" },

    // ── 消彈 Cancel & Overdrive (20) ──
    { id: "combo_master", cat: "cancel", name: "連擊大師",   pts: 90,  desc: "單局達成 30 連擊或消彈連段" },
    { id: "cancel_10",    cat: "cancel", name: "初試消彈",   pts: 40,  desc: "累計消掉 10 顆敵彈" },
    { id: "cancel_100",   cat: "cancel", name: "彈道清道夫", pts: 70,  desc: "累計消掉 100 顆敵彈" },
    { id: "cancel_500",   cat: "cancel", name: "五百發清場", pts: 110, desc: "累計消掉 500 顆敵彈" },
    { id: "cancel_2000",  cat: "cancel", name: "彈幕吸塵器", pts: 180, desc: "累計消掉 2,000 顆敵彈" },
    { id: "cancel_5000",  cat: "cancel", name: "真空火線",   pts: 280, desc: "累計消掉 5,000 顆敵彈" },
    { id: "cancel_10000", cat: "cancel", name: "彈幕支配者", pts: 420, desc: "累計消掉 10,000 顆敵彈" },
    { id: "ccombo_15",    cat: "cancel", name: "連環清路",   pts: 60,  desc: "單局達成 15 消彈連段" },
    { id: "ccombo_50",    cat: "cancel", name: "五十連消",   pts: 120, desc: "單局達成 50 消彈連段" },
    { id: "ccombo_80",    cat: "cancel", name: "八十連消",   pts: 180, desc: "單局達成 80 消彈連段" },
    { id: "ccombo_120",   cat: "cancel", name: "百二神手",   pts: 280, desc: "單局達成 120 消彈連段" },
    { id: "od_1",         cat: "cancel", name: "黃金時刻",   pts: 60,  desc: "首次進入 Overdrive 爆發狀態" },
    { id: "od_10",        cat: "cancel", name: "金箔風暴",   pts: 100, desc: "累計進入 Overdrive 10 次" },
    { id: "od_30",        cat: "cancel", name: "永動超載",   pts: 180, desc: "累計進入 Overdrive 30 次" },
    { id: "beam_1",       cat: "cancel", name: "光柱開炮！", pts: 70,  desc: "首次發射超載光柱" },
    { id: "beam_10",      cat: "cancel", name: "雷射演奏家", pts: 120, desc: "累計發射超載光柱 10 次" },
    { id: "beam_30",      cat: "cancel", name: "光束狂人",   pts: 200, desc: "累計發射超載光柱 30 次" },
    { id: "counter_1",    cat: "cancel", name: "拆砲高手",   pts: 110, desc: "首次用火線連攔三發拆掉紅王背砲" },
    { id: "counter_5",    cat: "cancel", name: "背砲毀滅者", pts: 180, desc: "累計拆掉紅王背砲 5 次" },
    { id: "run_cancel_300", cat: "cancel", name: "單局三百消", pts: 180, desc: "單局累計消彈 300 顆以上" },

    // ── 劇情 Story Mode (20) ──
    { id: "story_start",  cat: "story", name: "啟航！冒險篇", pts: 50,  desc: "首次踏入劇情模式" },
    { id: "story_ch1",    cat: "story", name: "第一章通關",   pts: 100, desc: "通過第 1 章・晨曦港警報" },
    { id: "story_ch2",    cat: "story", name: "第二章通關",   pts: 110, desc: "通過第 2 章・極光冰峽追擊" },
    { id: "story_ch3",    cat: "story", name: "第三章通關",   pts: 120, desc: "通過第 3 章・赤砂峽谷伏擊" },
    { id: "story_ch4",    cat: "story", name: "第四章通關",   pts: 140, desc: "通過第 4 章・熔火鍛爐的陰謀" },
    { id: "story_ch5",    cat: "story", name: "第五章通關",   pts: 160, desc: "通過第 5 章・風暴海上的重力燈塔" },
    { id: "story_ch6",    cat: "story", name: "第六章通關",   pts: 180, desc: "通過第 6 章・菌傘地心的秘密工坊" },
    { id: "story_ch7",    cat: "story", name: "第七章通關",   pts: 200, desc: "通過第 7 章・港灣逆襲・雙倍火力" },
    { id: "story_ch8",    cat: "story", name: "第八章通關",   pts: 220, desc: "通過第 8 章・冰原風暴・稜鏡審判" },
    { id: "story_ch9",    cat: "story", name: "第九章通關",   pts: 250, desc: "通過第 9 章・火山決戰・深淵引潮" },
    { id: "story_ch10",   cat: "story", name: "黃金發條重啟", pts: 400, desc: "通過第 10 章最終決戰！" },
    { id: "story_half",   cat: "story", name: "冒險過半",     pts: 150, desc: "劇情模式完成 5 個章節" },
    { id: "story_all",    cat: "story", name: "十章制霸",     pts: 450, desc: "通過劇情模式全部 10 個章節" },
    { id: "story_3s_1",   cat: "story", name: "三星首捷",     pts: 100, desc: "於任一劇情章節獲得 3 星評價" },
    { id: "story_3s_3",   cat: "story", name: "三星連勝",     pts: 160, desc: "於 3 個不同劇情章節獲得 3 星評價" },
    { id: "story_3s_6",   cat: "story", name: "王牌完美主義", pts: 260, desc: "於 6 個不同劇情章節獲得 3 星評價" },
    { id: "story_3s_10",  cat: "story", name: "十全三星傳說", pts: 500, desc: "全部 10 個劇情章節皆獲得 3 星！" },
    { id: "story_stars_15", cat: "story", name: "十五顆勝利星", pts: 150, desc: "劇情模式總星數達 15 顆" },
    { id: "story_stars_25", cat: "story", name: "廿五顆輝煌星", pts: 280, desc: "劇情模式總星數達 25 顆" },
    { id: "story_pts_5k", cat: "story", name: "故事賞金獵人", pts: 200, desc: "自劇情模式累計獲得 5,000 積分" },

    // ── 挑戰 Endless Challenge (18) ──
    { id: "chal_start",   cat: "challenge", name: "踏入無盡天際", pts: 50,  desc: "首次遊玩無盡挑戰模式" },
    { id: "wave_5",       cat: "challenge", name: "初遇巨艦",     pts: 70,  desc: "挑戰模式抵達第 5 波" },
    { id: "wave_10",      cat: "challenge", name: "深入星域",     pts: 100, desc: "抵達第 10 波" },
    { id: "wave_15",      cat: "challenge", name: "星海老兵",     pts: 130, desc: "抵達第 15 波" },
    { id: "wave_20",      cat: "challenge", name: "極限飛行員",   pts: 180, desc: "挑戰模式抵達第 20 波" },
    { id: "wave_25",      cat: "challenge", name: "廿五波狂想",   pts: 240, desc: "挑戰模式抵達第 25 波" },
    { id: "wave_30",      cat: "challenge", name: "天際一輪遊",   pts: 320, desc: "挑戰模式通過六星域抵達第 30 波" },
    { id: "wave_40",      cat: "challenge", name: "狂暴四十波",   pts: 400, desc: "挑戰模式抵達第 40 波" },
    { id: "wave_50",      cat: "challenge", name: "半百不死鳥",   pts: 500, desc: "挑戰模式抵達第 50 波" },
    { id: "score_25k",    cat: "challenge", name: "兩萬五千分",   pts: 110, desc: "單局獲得 25,000 分" },
    { id: "score_50k",    cat: "challenge", name: "五萬分傳說",   pts: 170, desc: "單局獲得 50,000 分" },
    { id: "score_100k",   cat: "challenge", name: "十萬分大師",   pts: 260, desc: "單局獲得 100,000 分" },
    { id: "score_250k",   cat: "challenge", name: "廿五萬分神話", pts: 420, desc: "單局獲得 250,000 分" },
    { id: "chal_boss_3",  cat: "challenge", name: "單局斬三王",   pts: 150, desc: "單局內擊破 3 名魔王" },
    { id: "chal_boss_5",  cat: "challenge", name: "單局斬五王",   pts: 250, desc: "單局內擊破 5 名魔王" },
    { id: "chal_runs_5",  cat: "challenge", name: "越戰越勇",     pts: 90,  desc: "累計挑戰出擊 5 次" },
    { id: "chal_runs_20", cat: "challenge", name: "不屈飛官",     pts: 180, desc: "累計挑戰出擊 20 次" },
    { id: "chal_pts_5k",  cat: "challenge", name: "挑戰獎金王",   pts: 220, desc: "自挑戰模式累計獲得 5,000 積分" },

    // ── 收藏 Collection & Shop (16) ──
    { id: "collector",    cat: "collection", name: "機庫收藏家",   pts: 200, desc: "解鎖機庫全部 6 架戰機" },
    { id: "ship_2",       cat: "collection", name: "第二架戰機",   pts: 60,  desc: "於機庫解鎖第 2 架戰機" },
    { id: "ship_4",       cat: "collection", name: "中隊成軍",     pts: 120, desc: "於機庫解鎖 4 架戰機" },
    { id: "perk_first",   cat: "collection", name: "初次改裝",     pts: 50,  desc: "購買任一項機庫永久強化" },
    { id: "perk_5",       cat: "collection", name: "王牌整備",     pts: 120, desc: "累計購買 5 階機庫永久強化" },
    { id: "perk_max",     cat: "collection", name: "全能機庫",     pts: 300, desc: "將所有機庫永久強化升到滿級" },
    { id: "skin_first",   cat: "collection", name: "換上新塗裝",   pts: 70,  desc: "取得第一款額外飛機皮膚" },
    { id: "skin_3",       cat: "collection", name: "造型時尚家",   pts: 140, desc: "收集 3 款額外皮膚" },
    { id: "skin_all_pts", cat: "collection", name: "積分精品館",   pts: 260, desc: "解鎖所有可用積分兌換的皮膚" },
    { id: "skin_premium", cat: "collection", name: "閃耀舞台燈",   pts: 220, desc: "入手任一款帶特效的尊榮皮膚" },
    { id: "skin_all",     cat: "collection", name: "全機隊塗裝王", pts: 480, desc: "收集遊戲中全部 11 款飛機皮膚" },
    { id: "bundle_1",     cat: "collection", name: "禮包拆封！",   pts: 60,  desc: "領取或購買第一個商城禮包" },
    { id: "bundle_3",     cat: "collection", name: "劇院常客",     pts: 160, desc: "累計領取或購買 3 次禮包" },
    { id: "pts_1k",       cat: "collection", name: "小康飛官",     pts: 60,  desc: "累計獲得 1,000 遊戲積分" },
    { id: "pts_5k",       cat: "collection", name: "黃金儲蓄家",   pts: 140, desc: "累計獲得 5,000 遊戲積分" },
    { id: "pts_15k",      cat: "collection", name: "富可敵國",     pts: 300, desc: "累計獲得 15,000 遊戲積分" },

    // ── 特技與榮耀 Feats & Meta (14) ──
    { id: "fully_loaded", cat: "feats", name: "火力全開",     pts: 120, desc: "單局將散彈與射速都升至滿級" },
    { id: "evolved",      cat: "feats", name: "終極形態",     pts: 120, desc: "單局將戰機進化至最終型態" },
    { id: "untouchable",  cat: "feats", name: "毫髮無傷",     pts: 100, desc: "第 3 波後，無傷通過一整波" },
    { id: "bomberman",    cat: "feats", name: "炸彈狂",       pts: 90,  desc: "單局使用 3 顆炸彈" },
    { id: "armed_up",     cat: "feats", name: "武裝完備",     pts: 150, desc: "單局取得 5 次強化" },
    { id: "cinema_lover", cat: "feats", name: "戲院首映禮",   pts: 50,  desc: "完整觀賞開場 1930 年代短動畫" },
    { id: "skip_intro",   cat: "feats", name: "迫不及待",     pts: 40,  desc: "跳過開場動畫直奔主選單" },
    { id: "rating_s",     cat: "feats", name: "S 級王牌",     pts: 180, desc: "單局結算拿到 S 或 SS 評級" },
    { id: "rating_ss",    cat: "feats", name: "SS 級傳奇",    pts: 320, desc: "單局結算拿到最高 SS 評級" },
    { id: "flawless_5",   cat: "feats", name: "五波不沾身",   pts: 160, desc: "累計 5 次第 3 波後無傷過波" },
    { id: "ach_25",       cat: "feats", name: "獎牌牆初成",   pts: 120, desc: "解鎖任意 25 項成就" },
    { id: "ach_50",       cat: "feats", name: "半壁江山",     pts: 220, desc: "解鎖任意 50 項成就" },
    { id: "ach_75",       cat: "feats", name: "黃金勳章牆",   pts: 350, desc: "解鎖任意 75 項成就" },
    { id: "ach_100",      cat: "feats", name: "百項傳奇達成", pts: 500, desc: "解鎖 100 項以上成就！" },
  ];
  return { STORY_ARC, STORY_CHAPTERS, STORY_STAR_CHESTS, PILOT_PROFILES, SKINS, SHOP_BUNDLES, ACHIEVEMENT_CATS, ACHIEVEMENTS };
})();
