import { useState } from 'react';
import type { MlpModelFile } from '../policy/mlp';
import { Card, CiBars, Missing, Page, Table, fmtCI, useJson, type Interval } from './charts';
import { LevelDots } from './EnvironmentPicker';
import { ENVIRONMENTS } from './environments';
import { Badge } from './kit';
import { policyName } from './SettingsPanel';

interface Row { env: string; policy: string; survivalS: Interval; deathRate: Interval; maxLength: Interval; kills: Interval }
interface Step { role: Role; gen: number; accepted: boolean; gain: number; lo: number; games: number }
export interface EvolutionData { seeds: [number, number]; seconds: number; rows: Row[]; log: Step[] }
type Role = 'survivor' | 'scorer' | 'hunter';

const ROLES: { id: Role; name: string; goal: string; colors: [string, string] }[] = [
  { id: 'survivor', name: '생존 부문', goal: '끝까지 살아남기', colors: ['#34d399', '#22d3ee'] },
  { id: 'scorer', name: '점수 부문', goal: '가장 크게 자라기', colors: ['#fbbf24', '#f97316'] },
  { id: 'hunter', name: '처치 부문', goal: '가장 많이 쓰러뜨리기', colors: ['#fb7185', '#a855f7'] },
];
const ENV_NAMES: Record<string, { name: string; desc: string }> = {
  mixed: { name: '기본 경기장', desc: '여러 AI 11마리' }, swarm: { name: '대혼전', desc: '약한 AI 16마리' }, pack: { name: '사냥꾼 무리', desc: '사냥꾼 5, 공격형 3' }, duel: { name: '1 대 1 결투', desc: '좁은 링에 사냥꾼 하나' },
  cage: { name: '새장', desc: '작은 경기장에 8마리' }, famine: { name: '기근', desc: '먹이가 거의 없음' }, giants: { name: '거인들', desc: '상대가 10배 길이로 시작' },
  lag: { name: '지연 세계', desc: '모두의 조작이 133 ms 늦음' }, physics: { name: '초고속 세계', desc: '다른 물리 규칙' },
};
type Metric = 'survivalS' | 'deathRate' | 'maxLength' | 'kills';
const METRICS: { key: Metric; label: string; unit: string; scale: number; digits: number }[] = [
  { key: 'maxLength', label: '최대 길이', unit: '', scale: 1, digits: 0 }, { key: 'kills', label: '처치', unit: '', scale: 1, digits: 2 },
  { key: 'survivalS', label: '생존 시간', unit: 's', scale: 1, digits: 0 }, { key: 'deathRate', label: '사망률', unit: '%', scale: 100, digits: 0 },
];

/** One dot per generation: filled where a challenger replaced the champion. */
function Lineage({ steps, colors }: { steps: Step[]; colors: [string, string] }) {
  return (
    <div className="flex flex-wrap gap-1" role="img" aria-label={`${steps.length}세대 중 ${steps.filter((s) => s.accepted).length}번 교체`}>
      {steps.map((s) => (
        <span key={s.gen} title={`${s.gen + 1}번째 도전: ${s.accepted ? '교체' : '유지'} (차이 ${s.gain.toFixed(3)}, 하한 ${s.lo.toFixed(3)}, ${s.games}판)`}
          className={`h-3 w-3 rounded-full ${s.accepted ? '' : 'border border-slate-300'}`} style={s.accepted ? { background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` } : undefined} />
      ))}
    </div>
  );
}

export function EvolutionView({ models }: { models: MlpModelFile[] }) {
  const { data, error } = useJson<EvolutionData>(`${import.meta.env.BASE_URL}data/evolution.json`);
  const [metric, setMetric] = useState<Metric>('maxLength');
  const m = METRICS.find((x) => x.key === metric)!;
  const name = (p: string) => (p === 'hunter' || p === 'survivor' || p === 'scorer' ? `${ROLES.find((r) => r.id === p)!.name} 챔피언` : p.startsWith('seed-') ? `${ROLES.find((r) => r.id === p.slice(5))!.name} (진화 전)` : policyName(p, models));
  const envs = data ? [...new Set(data.rows.map((r) => r.env))] : [];
  return (
    <Page title="진화 연구소" intro={<>Apex가 자기 가중치를 바꾼 도전자를 스스로 만들어 극한 환경에서 겨룹니다. 도전자가 <b>새로운 시드에서 확실히 이겼을 때만</b> 챔피언이 바뀝니다. 아래 환경별 성적은 진화에 한 번도 쓰지 않은 시드로 잰 것입니다.</>}>
      {data ? (
        <>
          {data.log.every((s) => !s.accepted) && (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700" data-testid="evolution-verdict">
              지금까지 도전 <b>{data.log.length}번</b>, 경기 <b>{data.log.reduce((a, s) => a + s.games, 0).toLocaleString()}판</b>. 원래 Apex를 확실히 이긴 도전자는 <b>없었습니다</b>. 가중치 조정만으로는 더 강해지기 어려운 지점에 가깝다는 뜻입니다.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-3">
            {ROLES.map((r) => {
              const steps = data.log.filter((s) => s.role === r.id);
              return (
                <section key={r.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4" data-testid={`role-${r.id}`}>
                  <div className="h-1.5 w-16 rounded-full" style={{ background: `linear-gradient(90deg, ${r.colors[0]}, ${r.colors[1]})` }} />
                  <h3 className="mt-3 text-base font-bold text-slate-900">{r.name}</h3>
                  <p className="text-sm text-slate-500">{r.goal}</p>
                  <p className="my-3 text-xs text-slate-600"><b className="text-lg tabular-nums text-slate-900">{steps.filter((s) => s.accepted).length}</b>번 교체 / {steps.length}번 도전 · {steps.reduce((a, s) => a + s.games, 0).toLocaleString()}판</p>
                  <Lineage steps={steps} colors={r.colors} />
                </section>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1" role="tablist">
              {METRICS.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={metric === x.key} onClick={() => setMetric(x.key)}
                  className={`h-8 rounded-lg px-3 text-xs font-medium ${metric === x.key ? 'bg-sky-600 text-on-solid' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{x.label}</button>
              ))}
            </div>
            <Badge>시드 {data.seeds[0]}–{data.seeds[1]}</Badge><Badge>한 판 최대 {data.seconds}초</Badge><Badge>수염 = 95% 신뢰구간</Badge>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {envs.map((e) => {
              const rows = data.rows.filter((r) => r.env === e), level = ENVIRONMENTS.find((x) => x.id === e)?.level;
              return (
                <Card key={e} title={ENV_NAMES[e]?.name ?? e} subtitle={<span className="flex items-center gap-2">{ENV_NAMES[e]?.desc}{level && <LevelDots level={level} />}</span>}
                  table={<Table head={['AI', ...METRICS.map((x) => x.label)]} rows={rows.map((r) => [name(r.policy), ...METRICS.map((x) => fmtCI(r[x.key], x.digits, x.scale))])} />}>
                  <CiBars rows={rows.map((r) => ({ label: name(r.policy), v: { mean: r[metric].mean * m.scale, lo: r[metric].lo * m.scale, hi: r[metric].hi * m.scale, n: r[metric].n } }))} unit={m.unit} digits={m.digits}
                    max={metric === 'deathRate' ? 100 : metric === 'survivalS' ? data.seconds : undefined} />
                </Card>
              );
            })}
          </div>
        </>
      ) : <Missing what="진화 결과" how={error ? `node dist-node/evolve.mjs export (${error})` : '불러오는 중…'} />}
    </Page>
  );
}
