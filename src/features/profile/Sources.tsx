import { Link } from 'react-router';

// Credit required by KOGL Type 1 (content/source/README.md). Nothing here may suggest NIKL endorses the app.
const SOURCES = [
  {
    title: '2017년 국제 통용 한국어 표준 교육과정 적용 연구(4단계), 어휘 등급 목록',
    year: '2017, revised 2020',
    url: 'https://www.korean.go.kr/front/reportData/reportDataView.do?mn_id=45&report_seq=932',
  },
  {
    title: '한국어 학습용 어휘 목록',
    year: '2003',
    url: 'https://www.korean.go.kr/front/etcData/etcDataView.do?mn_id=208&etc_seq=70',
  },
];

export function Sources() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Sources</h1>
      <p>Word selection uses these lists. Meanings, sentences and translations are written for this app with AI.</p>
      <ul className="space-y-3">
        {SOURCES.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer" className="break-words underline">
              <span lang="ko">{s.title}</span>
            </a>
            <p className="text-sm text-slate-600">
              National Institute of Korean Language (국립국어원) · {s.year} · Korea Open Government License (KOGL) Type 1: source indication
            </p>
          </li>
        ))}
      </ul>
      <p className="text-sm">Levels follow the grades of the NIKL standard curriculum, which TOPIK levels also use. Not an official TOPIK list.</p>
      <p className="text-sm">
        Fonts: Pretendard and Noto Serif KR, <a href={`${import.meta.env.BASE_URL}font-licenses.txt`} target="_blank" rel="noreferrer" className="underline">SIL Open Font License 1.1</a>.
      </p>
      <Link to="/profile" className="block underline">
        Back to Profile
      </Link>
    </div>
  );
}
