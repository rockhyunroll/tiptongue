import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import type { UserSettings } from '../../data/types';
import { records, study } from '../app-study';
import logo from '../../assets/tiptongue-logo-light-bg.svg';

/** Presenter's guide beside the PC phone frame (D-072), in Korean for the Korean audience (D-073). Hidden on phones by
 * index.css; it changes nothing the app does. No Korean study words here, so a step never looks like an answer card. */
const STEPS: [string, string, string][] = [
  ['오늘의 학습', '홈 · 문장 속 빈칸에 알맞은 말을 골라 넣기', '/'],
  ['오답 이유 확인', '어미를 틀리게 입력하면 어떤 실수인지 알려 줌', '/'],
  ['K-pop 팬 표현', 'K-culture 탭 · 팬 표현 첫 레슨', '/courses'],
  ['MZ 표현', 'K-culture 탭 · MZ 표현 첫 레슨, 쓰는 상황 안내', '/courses'],
  ['K-pop 브이로그로 배우기', 'K-culture 탭 · 원본 대사 듣고 빈칸 채우기', '/courses'],
  ['학습 기록', 'Report 탭 · 연속 학습, 달력, 배지', '/report'],
  ['단어장', 'Words 탭 · 뜻, 활용형, 예문', '/words'],
];

const HOST = document.createElement('aside');
HOST.id = 'demo-panel';
HOST.setAttribute('aria-label', '시연 안내');
HOST.lang = 'ko';

export function DemoPanel() {
  const navigate = useNavigate();
  const [plan, setPlan] = useState<UserSettings['plan'] | null>(null);
  useEffect(() => {
    document.body.append(HOST);
    study.settings().then((s) => setPlan(s.plan), () => setPlan(null));
    return () => HOST.remove();
  }, []);
  // Screens read the plan when they open, so a reload shows the new plan everywhere at once.
  const switchPlan = (next: UserSettings['plan']) => study.saveSettings({ plan: next }).then(() => location.reload());
  const [error, setError] = useState('');
  // The presenter asked for one press (D-074): everything goes and the app starts again at its first screen.
  const clear = () =>
    records.reset().then(
      () => location.replace(`${import.meta.env.BASE_URL}welcome`),
      () => setError('초기화하지 못했습니다. 아무것도 지우지 않았습니다.'),
    );

  return createPortal(
    <div className="space-y-5">
      <header className="space-y-1.5">
        <p className="text-xs font-bold tracking-wide text-primary">TIPTONGUE 시연</p>
        <img src={logo} alt="Tiptongue" className="h-10 w-auto" />
        <p className="text-sm text-slate-600">K-pop 팬을 위한 한국어 학습 앱. 실제 문장에 단어를 직접 넣고, 틀린 이유를 바로 알려 줍니다.</p>
      </header>

      <section className="space-y-2">
        <h2 className="section-title px-0!">요금제 전환 (시뮬레이션, 결제 없음)</h2>
        <div role="group" aria-label="시연 요금제" className="flex gap-2 [&>*]:flex-1">
          {(['free', 'paid'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={plan === p}
              onClick={() => plan !== p && void switchPlan(p)}
              className={`card min-h-11 p-3! text-left text-sm font-bold ${plan === p ? 'ring-2! ring-primary!' : ''}`}
            >
              {p === 'free' ? '무료' : '멤버십'}
              <span className="block text-xs font-normal text-slate-500">{p === 'free' ? '하루 5개' : '하루 최대 25개, 단어 저장'}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="section-title px-0!">추천 시연 순서</h2>
        <ol className="card space-y-0 py-1!">
          {STEPS.map(([title, detail, to], i) => (
            <li key={title}>
              <button type="button" onClick={() => navigate(to)} className="row w-full justify-start! gap-3 text-left">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span>
                <span>
                  <b className="block text-sm">{title}</b>
                  <span className="block text-xs text-slate-500">{detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-2 text-sm">
        <h2 className="section-title px-0!">실제 기능과 시뮬레이션</h2>
        <ul className="card space-y-1.5 py-3!">
          <li><b>실제 동작:</b> 답 채점과 피드백, 복습 일정(FSRS), 이 브라우저에 기록 저장</li>
          <li><b>시뮬레이션:</b> 로그인, 멤버십 결제, 어휘 백분위</li>
          <li><b>이번 버전에 없음:</b> AI 문제 생성, 기기 간 동기화, 알림</li>
          <li><b>초안:</b> 레슨 문장은 아직 원어민 검수 전</li>
        </ul>
      </section>

      <button type="button" onClick={() => void clear()} className="btn btn-plain w-full">
        시연 기록 지우고 처음부터
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-slate-500">시연 데이터는 이 브라우저에만 저장됩니다.</p>
    </div>,
    HOST,
  );
}
