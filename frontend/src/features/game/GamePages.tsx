import {
  BookOpen,
  CheckCircle2,
  Clock3,
  LockKeyhole,
  MapPin,
  Puzzle,
  Trophy,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Breadcrumb } from "../../components/Breadcrumb";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import {
  challengeSeconds,
  gameQuestions,
  gameRegions,
  isRegionCompleted,
  isRegionUnlocked,
  previousRegion,
  questionDuration,
  readGameAttempt,
  readGameResult,
  saveGameAttempt,
  saveGameResult,
  scoreResult,
  unlockScore,
  type GameRegion,
  type GameResult,
} from "./gameData";
import "./game.css";

const choosePath = "/tro-choi/chon-vung";
const challengePath = (id: string) => `/tro-choi/${id}/thu-thach`;
const resultPath = (id: string) => `/tro-choi/${id}/ket-qua`;

export function GameHomePage() {
  return (
    <div className="page-shell site-game">
      <Breadcrumb to="/" label="Trang chủ" current="Trò chơi" />
      <section className="game-home">
        <div>
          <h1>Âm Sắc Việt</h1>
          <h2>Thử thách mảnh ghép</h2>
          <p>
            Chọn một vùng trên bản đồ và trả lời câu hỏi để ghép nên hành trình
            khám phá di sản Việt Nam.
          </p>
          <Link className="button primary" to={choosePath}>
            Chơi ngay
          </Link>
        </div>
        <div className="game-features">
          <article>
            <MapPin size={25} />
            <h3>{gameRegions.length} vùng để khám phá</h3>
          </article>
          <article>
            <BookOpen size={25} />
            <h3>{gameQuestions.length} câu đố nhạc cụ</h3>
          </article>
          <article>
            <Clock3 size={25} />
            <h3>{challengeSeconds} giây mỗi câu</h3>
          </article>
          <article>
            <Puzzle size={25} />
            <h3>{unlockScore} đáp án đúng mở mảnh ghép</h3>
          </article>
        </div>
      </section>
      <div className="game-home-band">
        <h2>Bắt đầu hành trình của bạn</h2>
        <Link className="button secondary" to={choosePath}>
          Chọn vùng khám phá
        </Link>
      </div>
    </div>
  );
}

export function GameRegionPage() {
  const [params, setParams] = useSearchParams();
  const selected =
    gameRegions.find(({ id }) => id === params.get("vung")) || gameRegions[0];
  const choose = (region: GameRegion) =>
    setParams({ vung: region.id }, { replace: true });
  const completed = gameRegions.filter(isRegionCompleted);
  const prerequisite = previousRegion(selected);
  return (
    <div className="page-shell site-game">
      <Breadcrumb to="/tro-choi" label="Trò chơi" current="Chọn vùng" />
      <header className="site-page-heading">
        <h1>Chọn vùng để khám phá</h1>
      </header>
      <section className="game-region-grid" aria-label="Bản đồ các vùng">
        <div className="game-region-legend">
          {gameRegions.map((region) => (
            <button
              key={region.id}
              type="button"
              aria-pressed={region.id === selected.id}
              onClick={() => choose(region)}
            >
              <span
                style={{ backgroundColor: region.color }}
                aria-hidden="true"
              />
              {region.name}
            </button>
          ))}
        </div>
        <div className="game-region-map">
          <img
            src="/am-sac-viet/ban-do-vung.png"
            alt="Bản đồ minh họa sáu vùng của Việt Nam"
            width="488"
            height="894"
          />
          {gameRegions.map((region) => (
            <button
              key={region.id}
              type="button"
              aria-label={`Chọn ${region.name} trên bản đồ`}
              aria-pressed={region.id === selected.id}
              style={{
                left: `${region.position[0]}%`,
                top: `${region.position[1]}%`,
              }}
              onClick={() => choose(region)}
            >
              {completed.includes(region) ? (
                <CheckCircle2 size={19} aria-hidden="true" />
              ) : isRegionUnlocked(region) ? (
                <MapPin size={19} aria-hidden="true" />
              ) : (
                <LockKeyhole size={17} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <article className="game-region-card" aria-live="polite">
          <img src={selected.image} alt="" />
          <h2>{selected.name}</h2>
          <p>{selected.description}</p>
          {isRegionCompleted(selected) && (
            <p className="game-unlocked">
              <Puzzle size={17} /> Đã mở khóa mảnh ghép
            </p>
          )}
          {isRegionUnlocked(selected) ? (
            <Link className="button primary" to={challengePath(selected.id)}>
              {isRegionCompleted(selected) ? "Khám phá lại" : "Khám phá"}
            </Link>
          ) : (
            <p className="game-locked">
              <LockKeyhole size={17} /> Hoàn thành vùng {prerequisite?.name} để
              mở khóa.
            </p>
          )}
        </article>
      </section>
      <section
        className="game-puzzle-collection"
        aria-labelledby="game-collection-title"
      >
        <div className="game-collection-heading">
          <h2 id="game-collection-title">
            <Puzzle size={22} /> Bộ sưu tập mảnh ghép
          </h2>
          <strong>
            {completed.length}/{gameRegions.length} đã mở khóa
          </strong>
        </div>
        <progress
          value={completed.length}
          max={gameRegions.length}
          aria-label="Tiến độ mở khóa mảnh ghép"
        />
        <ul className="game-puzzle-grid">
          {gameRegions.map((region) => {
            const collected = completed.includes(region);
            return (
              <li key={region.id}>
                <button
                  type="button"
                  onClick={() => choose(region)}
                  aria-pressed={selected.id === region.id}
                  className={collected ? "collected" : undefined}
                >
                  {collected ? <Puzzle size={25} /> : <LockKeyhole size={21} />}
                  <strong>{region.name}</strong>
                  <small>{collected ? "Đã mở khóa" : "Chưa mở khóa"}</small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function GameRouteEmpty({ title }: { title: string }) {
  return (
    <div className="page-shell narrow-page">
      <EmptyState title={title} icon={<Puzzle size={28} />}>
        <Link className="button primary" to={choosePath}>
          Chọn vùng khám phá
        </Link>
      </EmptyState>
    </div>
  );
}

function Challenge({ region }: { region: GameRegion }) {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(() => readGameAttempt(region));
  const [seconds, setSeconds] = useState(() =>
    Math.ceil(attempt.remaining / 1000),
  );
  const deadline = useRef<number | null>(null);
  const questionTitle = useRef<HTMLHeadingElement>(null);
  const question = gameQuestions[attempt.index];
  const answer = attempt.answers[attempt.index];
  const answered = attempt.answers.length > attempt.index;
  const mapPath = `${choosePath}?vung=${region.id}`;

  useEffect(() => {
    saveGameAttempt(region, attempt);
    if (answered) {
      deadline.current = null;
      return;
    }

    let remaining = attempt.remaining;
    function tick() {
      if (deadline.current === null) return;
      remaining = Math.max(0, deadline.current - Date.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining === 0) {
        deadline.current = null;
        setAttempt((current) =>
          current === attempt
            ? { ...current, answers: [...current.answers, null], remaining: 0 }
            : current,
        );
      }
    }

    function pause() {
      if (deadline.current !== null) {
        remaining = Math.max(0, deadline.current - Date.now());
        deadline.current = null;
      }
      saveGameAttempt(region, { ...attempt, remaining });
    }

    function visibilityChanged() {
      if (document.hidden) {
        pause();
      } else if (deadline.current === null) {
        deadline.current = Date.now() + remaining;
        tick();
      }
    }

    visibilityChanged();
    const timer = window.setInterval(tick, 100);
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", visibilityChanged);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", visibilityChanged);
      pause();
    };
  }, [answered, attempt, region]);

  useEffect(() => {
    questionTitle.current?.focus({ preventScroll: true });
  }, [attempt.index]);

  function submitAnswer(option: number) {
    if (answered) return;
    const remaining =
      deadline.current === null
        ? 0
        : Math.max(0, deadline.current - Date.now());
    const selected = remaining > 0 ? option : null;
    setSeconds(Math.ceil(remaining / 1000));
    setAttempt((current) =>
      current === attempt
        ? { ...current, answers: [...current.answers, selected], remaining }
        : current,
    );
  }

  function advance() {
    if (!answered) return;
    if (attempt.answers.length === gameQuestions.length) {
      const result = { answers: attempt.answers };
      saveGameResult(region, result);
      navigate(resultPath(region.id), { replace: true, state: result });
      return;
    }
    setSeconds(challengeSeconds);
    setAttempt({
      ...attempt,
      index: attempt.index + 1,
      remaining: questionDuration,
    });
  }

  return (
    <div className="page-shell site-game">
      <Breadcrumb to={mapPath} label={region.name} current="Thử thách" />
      <div
        className="game-challenge"
        onKeyDown={(event) => {
          if (
            answered ||
            event.repeat ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          )
            return;
          const index = ["a", "b", "c", "d"].indexOf(event.key.toLowerCase());
          if (index === -1) return;
          event.preventDefault();
          submitAnswer(index);
        }}
      >
        <header className="site-page-heading">
          <h1>Thử thách mảnh ghép</h1>
        </header>
        <div className="game-progress">
          <span>
            Câu {attempt.index + 1}/{gameQuestions.length}
          </span>
          <progress
            max={gameQuestions.length}
            value={attempt.answers.length}
            aria-label="Tiến độ thử thách"
          />
          <span
            className={`game-timer${!answered && seconds <= 3 ? " urgent" : ""}`}
            role="timer"
            aria-label="Thời gian còn lại"
          >
            <Clock3 size={17} /> {seconds} giây
          </span>
        </div>
        <img className="game-question-image" src={region.image} alt="" />
        <h2 ref={questionTitle} tabIndex={-1}>
          {question.prompt}
        </h2>
        <div className="game-options" role="group" aria-label="Chọn đáp án">
          {question.options.map((option, index) => {
            const status = answered
              ? index === question.correct
                ? "correct"
                : index === answer
                  ? "wrong"
                  : undefined
              : undefined;
            return (
              <button
                className={status}
                key={option}
                type="button"
                disabled={answered}
                onClick={() => submitAnswer(index)}
              >
                <span aria-hidden="true">{"ABCD"[index]}</span>
                {option}
                {status === "correct" && (
                  <CheckCircle2
                    size={19}
                    className="game-correct-icon"
                    aria-label="Đáp án đúng"
                  />
                )}
              </button>
            );
          })}
        </div>
        {answered && (
          <div
            className={`game-feedback${answer === question.correct ? " correct" : ""}`}
            role="status"
          >
            <strong>
              {answer === null
                ? "Hết thời gian!"
                : answer === question.correct
                  ? "Chính xác!"
                  : "Chưa chính xác!"}
            </strong>
            <p>{question.explanation}</p>
          </div>
        )}
        <div className="button-row game-challenge-actions">
          <Link className="button secondary" to={mapPath}>
            Quay lại bản đồ
          </Link>
          <Button onClick={advance} disabled={!answered}>
            {attempt.index === gameQuestions.length - 1
              ? "Xem kết quả"
              : "Câu tiếp theo"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function GameChallengePage() {
  const { vung } = useParams();
  const region = gameRegions.find(({ id }) => id === vung);
  if (!region) return <GameRouteEmpty title="Không tìm thấy vùng" />;
  if (!isRegionUnlocked(region))
    return <GameRouteEmpty title="Vùng này chưa mở khóa" />;
  return <Challenge key={region.id} region={region} />;
}

export function GameResultPage() {
  const { vung } = useParams();
  const location = useLocation();
  const region = gameRegions.find(({ id }) => id === vung);
  if (!region) return <GameRouteEmpty title="Không tìm thấy vùng" />;
  const current = location.state as GameResult | null;
  const result =
    current?.answers?.length === gameQuestions.length
      ? current
      : readGameResult(region);
  if (!result) return <GameRouteEmpty title="Bạn chưa chơi thử thách này" />;
  const score = scoreResult(result);
  const unlocked = score >= unlockScore;
  const nextRegion = unlocked
    ? gameRegions[gameRegions.indexOf(region) + 1] || region
    : region;
  return (
    <div className="page-shell site-game">
      <Breadcrumb to={choosePath} label="Trò chơi" current="Kết quả" />
      <div className="game-result">
        <span className="game-result-icon">
          {unlocked ? <Trophy size={36} /> : <Puzzle size={36} />}
        </span>
        <h1>{unlocked ? "Chúc mừng bạn!" : "Kết quả thử thách"}</h1>
        <article className="game-region-card">
          <h2>{region.name}</h2>
          <p>
            <strong>
              {score}/{gameQuestions.length} câu đúng.
            </strong>{" "}
            {result.answers.includes(null)
              ? "Có câu hết giờ."
              : "Bạn đã hoàn thành lượt chơi."}
          </p>
          {unlocked ? (
            <>
              <img src={region.image} alt="" />
              <p className="game-unlocked">
                Bạn đã mở khóa mảnh ghép vùng này!
              </p>
            </>
          ) : (
            <p>
              {isRegionCompleted(region)
                ? "Bạn đã mở mảnh ghép của vùng này ở lượt trước."
                : `Đạt ít nhất ${unlockScore} câu đúng để mở khóa mảnh ghép.`}
            </p>
          )}
          <Link
            className="button primary"
            to={`${choosePath}?vung=${nextRegion.id}`}
          >
            {unlocked ? "Tiếp tục khám phá" : "Quay lại bản đồ"}
          </Link>
          {!unlocked && (
            <Link className="button secondary" to={challengePath(region.id)}>
              Chơi lại
            </Link>
          )}
        </article>
        <details className="game-review">
          <summary>
            <BookOpen size={19} /> Xem lại đáp án
          </summary>
          <ol>
            {gameQuestions.map((question, index) => {
              const chosen = result.answers[index];
              const correct = chosen === question.correct;
              return (
                <li key={question.prompt}>
                  <strong>{question.prompt}</strong>
                  <p>
                    {chosen === null
                      ? "Hết thời gian"
                      : `Bạn chọn ${question.options[chosen]}`}
                  </p>
                  <p className="game-review-correct">
                    <CheckCircle2 size={17} />{" "}
                    {correct
                      ? "Chính xác"
                      : `Đáp án đúng là ${question.options[question.correct]}`}
                  </p>
                </li>
              );
            })}
          </ol>
        </details>
      </div>
    </div>
  );
}
