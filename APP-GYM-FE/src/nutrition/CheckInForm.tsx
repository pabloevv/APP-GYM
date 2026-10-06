import { useState } from 'react';
import type { CheckIn,NutritionState } from './types';
import { nutritionApi } from './api';
export const localDate=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const empty=():CheckIn=>({date:localDate(),hunger:5,energy:7,performance:7,recovery:7,dietDifficulty:4,nutritionAdherence:85,mealPlanAdherence:85,trackingAdherence:85,trackingFatigue:3,completedWorkouts:3,averageSteps:null,averageWeight:null,waistCm:null,averageCalories:null,realistic:'mostly',issues:[],notes:''});
const issueLabels=[['hunger','Mucha hambre'],['cooking','Demasiada cocina'],['budget','Muy caro'],['repetition','Muy repetitivo'],['rigidity','Muy restrictivo'],['tracking','Demasiado registro'],['structure','Falta estructura'],['availability','Alimentos no disponibles'],['social','Conflicto con vida social'],['dislike','Comidas que no me gustan'],['schedule','Horario'],['other','Otro']];
interface Props {state:NutritionState;busy:boolean;perform:(operation:()=>Promise<NutritionState>,message:string)=>Promise<boolean>}
export function CheckInForm({state,busy,perform}:Props) {
  const [c,setC]=useState<CheckIn>(empty);const [weight,setWeight]=useState('');const [weightDate,setWeightDate]=useState(localDate);
  const numeric=!!state.plan?.safety.calorieTargetsAllowed;const last=state.checkIns.at(-1);
  const set=<K extends keyof CheckIn>(key:K,value:CheckIn[K])=>setC(old=>({...old,[key]:value}));
  const score=(key:keyof CheckIn,label:string,max=10,min=1)=><label className="nut-range" key={key}><span>{label}<strong>{String(c[key])}{max===100?'%':''}</strong></span><input type="range" min={min} max={max} value={Number(c[key])} onChange={e=>set(key,Number(e.target.value) as never)}/></label>;
  const number=(key:keyof CheckIn,label:string,min:number,max:number,optional=true)=><label className="nut-field" key={key}>{label}<input type="number" min={min} max={max} step="any" required={!optional} value={c[key]==null?'':String(c[key])} onChange={e=>set(key,(e.target.value===''?null:Number(e.target.value)) as never)}/></label>;
  return <div className="nut-checkin-layout">
    <section className="nut-panel"><span className="nut-eyebrow">7 DÍAS. UN PASO PEQUEÑO.</span><h2>¿Cómo te fue esta semana?</h2><p className="nut-help">Tu bienestar y lo fácil que fue seguir el plan pesan tanto como las cifras.</p>
      <form onSubmit={e=>{e.preventDefault();void perform(()=>nutritionApi.check(state.revision,c),'Revisión guardada. Tu plan sigue tu vida real.');}}>
        <label className="nut-field">Fecha de revisión<input type="date" required value={c.date} max={localDate()} onChange={e=>set('date',e.target.value)}/></label>
        <div className="nut-form-grid">{score('hunger','Hambre')}{score('energy','Energía')}{score('performance','Rendimiento')}{score('recovery','Recuperación')}{score('dietDifficulty','Dificultad del plan')}{score('trackingFatigue','Molestia al registrar',10,0)}{score('nutritionAdherence','Adherencia alimentaria',100,0)}{score('mealPlanAdherence','Adherencia al menú',100,0)}{score('trackingAdherence','Constancia al registrar',100,0)}
          {number('completedWorkouts','Entrenamientos completados',0,21,false)}{number('averageSteps','Pasos diarios medios (opcional)',0,60000)}
          {numeric&&<>{number('averageWeight','Peso medio (kg, opcional)',20,350)}{number('waistCm','Cintura (cm, opcional)',30,220)}{number('averageCalories','Ingesta media conocida (kcal, opcional)',300,10000)}</>}
        </div>
        <fieldset className="nut-choice-field"><legend>¿Fue realista este plan?</legend><div className="nut-choice-row">{[['yes','Sí'],['mostly','En gran parte'],['no','No']].map(([id,label])=><label key={id}><input type="radio" name="realistic" checked={c.realistic===id} onChange={()=>set('realistic',id)}/>{label}</label>)}</div></fieldset>
        {c.realistic!=='yes'&&<fieldset className="nut-choice-field"><legend>¿Qué lo hizo difícil?</legend><div className="nut-check-grid">{issueLabels.map(([id,label])=><label className="nut-check" key={id}><input type="checkbox" checked={c.issues.includes(id)} onChange={e=>set('issues',e.target.checked?[...c.issues,id]:c.issues.filter(i=>i!==id))}/>{label}</label>)}</div></fieldset>}
        <label className="nut-field">Algo más que quieras contarnos<textarea rows={3} maxLength={2000} value={c.notes} onChange={e=>set('notes',e.target.value)}/></label>
        <button className="primary-button" disabled={busy}>{busy?'Guardando…':'Guardar revisión semanal'}</button>
      </form>
    </section>
    <aside className="nut-aside">
      {numeric&&<section className="nut-panel"><h3>Tu tendencia, a tu ritmo</h3><p className="nut-help">Peso opcional. Si te resulta cómodo, registra varias mañanas bajo condiciones parecidas. Un dato aislado no activa ajustes.</p>
        <form onSubmit={e=>{e.preventDefault();void perform(()=>nutritionApi.weight(state.revision,weightDate,Number(weight)),'Peso registrado. Observamos tendencias, no un día.').then(()=>setWeight(''));}}><label className="nut-field">Fecha del peso<input type="date" required max={localDate()} value={weightDate} onChange={e=>setWeightDate(e.target.value)}/></label><label className="nut-field">Peso de la mañana (kg)<input type="number" required min={20} max={350} step="0.1" value={weight} onChange={e=>setWeight(e.target.value)}/></label><button className="secondary-button" disabled={busy}>Registrar peso opcional</button></form>
        <p className="nut-help">{state.weights.length} registros. Promedio móvil de 7 días; mínimo 14 días interpretables para ajustes habituales.</p>
      </section>}
      {last?.proposal&&<section className="nut-panel nut-decision"><span className="nut-eyebrow">ÚLTIMA REVISIÓN · {last.date}</span><h3>{last.proposal.action==='propose'?'Propuesta para revisar':last.proposal.action==='refer'?'Cuidemos tu bienestar':'Seguimos tu ritmo'}</h3><p>{last.proposal.reason}</p>
        {last.preferenceChanges?.length&&<p className="nut-help">Adaptaciones: {last.preferenceChanges.join(', ')}.</p>}
        {last.proposal.action==='propose'&&!last.acceptedAt&&numeric&&<><strong>{last.proposal.delta>0?'+':''}{last.proposal.delta} kcal/día → {last.proposal.proposedCalories} kcal</strong><p className="nut-help">{last.proposal.note}</p><button className="primary-button" disabled={busy} onClick={()=>void perform(()=>nutritionApi.accept(state.revision),'Ajuste validado y aplicado.')}>Aceptar ajuste revisado</button></>}
        {last.acceptedAt&&<p className="nut-help">Ajuste aceptado. Damos tiempo al nuevo plan.</p>}
        {numeric&&last.proposal.trend?.interpretable&&<p className="nut-help">Tendencia: aproximadamente {last.proposal.trend.percentPerWeek}% del peso por semana.</p>}
      </section>}
      <section className="nut-panel"><h3>Una semana difícil trae información</h3><p className="nut-help">Si cocinar, comprar o registrar cuesta demasiado, cambiamos esa parte del plan. La baja adherencia no se resuelve restringiendo más.</p>{state.checkIns.slice(-5).reverse().map(ch=><div className="nut-history" key={ch.date}><span>{ch.date}</span><strong>Adherencia {ch.nutritionAdherence}%</strong></div>)}</section>
    </aside>
  </div>;
}
