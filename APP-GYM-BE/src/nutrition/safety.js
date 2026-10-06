export const education = [
  'Construye comidas con una fuente de proteína, carbohidratos, frutas o vegetales y grasas según tus necesidades.',
  'Mantén comidas regulares. No necesitas compensar una comida social saltándote otras comidas ni haciendo ejercicio extra.',
  'Tu alimentación puede incluir alimentos familiares y favoritos. La constancia y el bienestar importan.',
];
export function screenSafety(p) {
  const reasons = []; const bmi = p.weightKg / (p.heightCm/100)**2;
  if(!p.screenCompleted) reasons.push('Completa las preguntas de salud antes de crear objetivos numéricos.');
  if(p.age<18) reasons.push('En menores, la alimentación debe considerar crecimiento y supervisión profesional.');
  if(p.safetyConditions.length) reasons.push('Tu condición de salud requiere evaluación por un profesional de salud o nutrición.');
  if(p.behaviorFlags.length) reasons.push('Algunas respuestas sobre tu relación con la comida merecen apoyo profesional. Reducimos el seguimiento numérico.');
  if(bmi<18.5) reasons.push('Tu peso relativo a la altura merece evaluación antes de usar un plan automático. Esto no es un diagnóstico.');
  const highLoad=p.trainingDays.length+p.cardioDays>=5 || (p.sport&&p.sessionMinutes>=90);
  if(p.redsSymptoms.length>=2 || (highLoad&&p.redsSymptoms.length>=1)) reasons.push('Algunas respuestas pueden indicar que tu ingesta energética necesita evaluación por medicina deportiva o nutrición deportiva. No es un diagnóstico de REDs.');
  if(p.requestedCalories!=null&&p.requestedCalories<1500) reasons.push('El objetivo solicitado queda fuera del rango permitido para planificación automática. Necesitas evaluación individual.');
  if(p.allergies.includes('other')||p.intolerance.includes('other')||p.religiousRestrictions) reasons.push('Necesitamos verificar tus restricciones especiales antes de elegir alimentos automáticamente.');
  return {status:reasons.length?'education-only':'eligible',reasons,education,calorieTargetsAllowed:!reasons.length,precisionAllowed:!reasons.length,bmi:Math.round(bmi*10)/10};
}
