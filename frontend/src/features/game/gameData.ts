type Question = {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
};

export type GameRegion = {
  id: string;
  name: string;
  color: string;
  position: [number, number];
  image: string;
  description: string;
};

const heritage = "/heritages/";
const artwork = "/am-sac-viet/";

export const gameRegions: GameRegion[] = [
  {
    id: "trung-du-mien-nui-phia-bac",
    name: "Trung du và miền núi phía Bắc",
    color: "#c7443e",
    position: [22, 10.5],
    image: artwork + "trong-dong.png",
    description:
      "Mở đầu hành trình ở vùng núi phía Bắc, từ vị trí trên bản đồ đến hình ảnh và hoa văn di sản.",
  },
  {
    id: "dong-bang-song-hong",
    name: "Đồng bằng sông Hồng",
    color: "#d77b2e",
    position: [42.4, 17],
    image: heritage + "demo-thap-rua.jpg",
    description:
      "Nhận diện các công trình gắn với lịch sử và ký ức đô thị của Hà Nội.",
  },
  {
    id: "bac-trung-bo-duyen-hai-mien-trung",
    name: "Bắc Trung Bộ và duyên hải miền Trung",
    color: "#aa8510",
    position: [51, 42],
    image: heritage + "co-do-hue.jpg",
    description: "Khám phá những dấu ấn kiến trúc của Huế, Hội An và Mỹ Sơn.",
  },
  {
    id: "tay-nguyen",
    name: "Tây Nguyên",
    color: "#367e69",
    position: [64.8, 71.5],
    image: artwork + "ban-do-vung.png",
    description:
      "Tìm vị trí Tây Nguyên trên bản đồ, rồi khám phá hình dáng của nhạc cụ truyền thống.",
  },
  {
    id: "dong-nam-bo",
    name: "Đông Nam Bộ",
    color: "#317c75",
    position: [50, 81.2],
    image: heritage + "dinh-doc-lap.jpg",
    description:
      "Tìm Đông Nam Bộ trên bản đồ và nhận diện các di tích lịch sử ở Thành phố Hồ Chí Minh.",
  },
  {
    id: "dong-bang-song-cuu-long",
    name: "Đồng bằng sông Cửu Long",
    color: "#646bad",
    position: [36.3, 90.2],
    image: artwork + "hoa-sen-trai.png",
    description:
      "Hoàn thiện mảnh ghép ở cực Nam và nhận diện các hình ảnh quen thuộc của Âm Sắc Việt.",
  },
];

export const challengeSeconds = 12;
export const unlockScore = 5;
export const questionDuration = challengeSeconds * 1000;

type Answer = number | null;
export type GameResult = { answers: Answer[] };
export type GameAttempt = GameResult & {
  index: number;
  remaining: number;
};

export const newGameAttempt = (): GameAttempt => ({
  answers: [],
  index: 0,
  remaining: questionDuration,
});

export function scoreResult({ answers }: GameResult) {
  return answers.filter(
    (answer, index) => answer === gameQuestions[index]?.correct,
  ).length;
}

const gameKey = (region: GameRegion, name: string) =>
  `am-sac-viet.game.v2.${region.id}.${name}`;

function validAnswers(answers: unknown): answers is Answer[] {
  return (
    Array.isArray(answers) &&
    answers.length <= gameQuestions.length &&
    answers.every(
      (answer, index) =>
        answer === null ||
        (Number.isInteger(answer) &&
          answer >= 0 &&
          answer < gameQuestions[index].options.length),
    )
  );
}

export function readGameAttempt(region: GameRegion): GameAttempt {
  try {
    const attempt: GameAttempt | null = JSON.parse(
      sessionStorage.getItem(gameKey(region, "attempt")) || "null",
    );
    if (
      attempt &&
      validAnswers(attempt.answers) &&
      Number.isInteger(attempt.index) &&
      attempt.index >= 0 &&
      attempt.index < gameQuestions.length &&
      [attempt.index, attempt.index + 1].includes(attempt.answers.length) &&
      Number.isFinite(attempt.remaining) &&
      attempt.remaining >= 0 &&
      attempt.remaining <= questionDuration
    ) {
      return attempt;
    }
  } catch {
    // A new attempt remains available when browser storage is blocked.
  }
  return newGameAttempt();
}

export function saveGameAttempt(region: GameRegion, attempt: GameAttempt) {
  try {
    sessionStorage.setItem(gameKey(region, "attempt"), JSON.stringify(attempt));
  } catch {
    // Keep the current round playable.
  }
}

export function readGameResult(region: GameRegion): GameResult | null {
  try {
    const result: GameResult | null = JSON.parse(
      sessionStorage.getItem(gameKey(region, "result")) || "null",
    );
    return result &&
      validAnswers(result.answers) &&
      result.answers.length === gameQuestions.length
      ? result
      : null;
  } catch {
    return null;
  }
}

export function saveGameResult(region: GameRegion, result: GameResult) {
  try {
    sessionStorage.setItem(gameKey(region, "result"), JSON.stringify(result));
    sessionStorage.removeItem(gameKey(region, "attempt"));
    if (scoreResult(result) >= unlockScore) {
      localStorage.setItem(gameKey(region, "completed"), "true");
    }
  } catch {
    // The current result also travels with the route.
  }
}

export function isRegionCompleted(region: GameRegion) {
  try {
    return (
      localStorage.getItem(gameKey(region, "completed")) === "true" ||
      sessionStorage.getItem(`am-sac-viet.game.${region.id}.unlocked`) ===
        "true" ||
      scoreResult(readGameResult(region) || { answers: [] }) >= unlockScore
    );
  } catch {
    return false;
  }
}

export function previousRegion(region: GameRegion) {
  return gameRegions[gameRegions.indexOf(region) - 1];
}

export function isRegionUnlocked(region: GameRegion) {
  const previous = previousRegion(region);
  return !previous || isRegionCompleted(previous) || isRegionCompleted(region);
}

export const gameQuestions: Question[] = [
  {
    prompt: "Nhạc cụ truyền thống nào của Việt Nam chỉ có một dây?",
    options: ["Đàn bầu", "Đàn tranh", "Đàn nguyệt", "Đàn nhị"],
    correct: 0,
    explanation:
      "Đàn bầu là nhạc cụ một dây. Người chơi kết hợp gảy dây, chạm điểm nút và điều khiển cần đàn để tạo âm thanh.",
  },
  {
    prompt: "Đàn T’rưng thường được chế tác từ vật liệu nào?",
    options: ["Đồng", "Tre, nứa", "Đá cẩm thạch", "Thủy tinh"],
    correct: 1,
    explanation:
      "Đàn T’rưng gồm những ống tre hoặc nứa có độ dài khác nhau, tạo nên các cao độ khác nhau khi được gõ.",
  },
  {
    prompt: "Không gian văn hóa cồng chiêng gắn liền với vùng nào?",
    options: [
      "Đồng bằng sông Hồng",
      "Đông Nam Bộ",
      "Tây Nguyên",
      "Đồng bằng sông Cửu Long",
    ],
    correct: 2,
    explanation:
      "Không gian văn hóa cồng chiêng Tây Nguyên gắn với đời sống cộng đồng và nhiều nghi lễ truyền thống.",
  },
  {
    prompt: "Nhạc cụ nào có bầu đàn hình tròn giống mặt trăng?",
    options: ["Đàn bầu", "Sáo trúc", "Trống cơm", "Đàn nguyệt"],
    correct: 3,
    explanation: "Đàn nguyệt, còn gọi là đàn kìm, có bầu đàn tròn và hai dây.",
  },
  {
    prompt: "Đàn nhị thuộc nhóm nhạc cụ nào?",
    options: [
      "Nhạc cụ dây kéo",
      "Nhạc cụ hơi",
      "Nhạc cụ gõ",
      "Nhạc cụ điện tử",
    ],
    correct: 0,
    explanation:
      "Đàn nhị là nhạc cụ dây kéo có hai dây, được diễn tấu bằng cung vĩ.",
  },
  {
    prompt: "Loại hình nghệ thuật nào gắn với Bắc Ninh và Bắc Giang?",
    options: ["Đờn ca tài tử", "Quan họ", "Hát bội", "Bài chòi"],
    correct: 1,
    explanation:
      "Dân ca Quan họ gắn với vùng Kinh Bắc, tiêu biểu là Bắc Ninh và Bắc Giang.",
  },
  {
    prompt: "Đờn ca tài tử gắn bó đặc biệt với khu vực nào?",
    options: ["Tây Bắc", "Đông Bắc", "Nam Bộ", "Tây Nguyên"],
    correct: 2,
    explanation:
      "Đờn ca tài tử là loại hình nghệ thuật âm nhạc truyền thống tiêu biểu của Nam Bộ.",
  },
  {
    prompt: "Sáo trúc phát ra âm thanh chủ yếu nhờ yếu tố nào?",
    options: [
      "Dây đàn rung",
      "Màng trống rung",
      "Các thanh kim loại rung",
      "Cột không khí dao động",
    ],
    correct: 3,
    explanation:
      "Sáo trúc thuộc nhóm nhạc cụ hơi. Luồng hơi thổi làm cột không khí trong ống sáo dao động.",
  },
];
