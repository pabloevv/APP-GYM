import { Router } from 'express';
import { createNutritionService } from '../services/nutrition.service.js';
export function nutritionRouter(requireAuth,service=createNutritionService()) {
  const router=Router();router.use(requireAuth);
  const handle=fn=>async(req,res,next)=>{try{res.json(await fn(req));}catch(error){res.status(error.status??500);next(error);}};
  router.get('/metadata',handle(()=>service.metadata()));
  router.get('/',handle(req=>service.get(req.user.id)));
  router.post('/preview',handle(req=>service.preview(req.user.id,req.body)));
  router.put('/profile',handle(req=>service.saveProfile(req.user.id,req.body)));
  router.put('/pantry',handle(req=>service.pantry(req.user.id,req.body)));
  router.post('/meal-choices',handle(req=>service.mealChoice(req.user.id,req.body)));
  router.get('/swaps',handle(req=>service.swaps(req.user.id,Number(req.query.day),String(req.query.mealId),Number(req.query.itemIndex))));
  router.post('/swap',handle(req=>service.swap(req.user.id,req.body)));
  router.post('/weights',handle(req=>service.weight(req.user.id,req.body)));
  router.post('/check-ins',handle(req=>service.checkIn(req.user.id,req.body)));
  router.post('/adjustments/accept',handle(req=>service.acceptAdjustment(req.user.id,req.body)));
  router.post('/logs',handle(req=>service.log(req.user.id,req.body)));
  return router;
}
