import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { FREE_ITEM_IDS, getItem, isEquipSlot, isPurchasable } from '@ludo/shared';
import { effectiveCatalog, effectiveItem } from '../lib/storeCatalog';
import { HttpError } from '../lib/errors';
import { Transaction } from '../models/Transaction';
import { User, UserDoc } from '../models/User';
import { toPublic } from './auth';
import { authenticate } from './users';

type AuthedReq = Request & { user: InstanceType<typeof User> };
const wrap =
  (fn: (req: AuthedReq, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedReq, res).catch(next);

const body = z.object({ itemId: z.string().min(1).max(64) });
const fresh = async (id: unknown) => toPublic((await User.findById(id).lean()) as unknown as UserDoc);

export const storeRouter = Router();
storeRouter.use(async (req, _res, next) => {
  try {
    (req as AuthedReq).user = await authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
    next();
  } catch (e) {
    next(e);
  }
});

storeRouter.get('/', wrap(async (req, res) => {
  const owned = new Set([...FREE_ITEM_IDS, ...req.user.inventory]);
  res.json((await effectiveCatalog()).map((item) => ({ ...item, owned: owned.has(item.id), purchasable: isPurchasable(item) })));
}));

/** Purchases are a single atomic update guarded by balance and ownership, so double-clicks and races cannot overspend or double-buy. */
storeRouter.post('/buy', wrap(async (req, res) => {
  const { itemId } = body.parse(req.body);
  const item = await effectiveItem(itemId);
  if (!item) throw new HttpError(404, 'Item not found');
  if (!isPurchasable(item)) throw new HttpError(400, 'This item is not for sale');
  if (FREE_ITEM_IDS.includes(itemId)) throw new HttpError(400, 'You already own this item');

  const r = await User.updateOne(
    { _id: req.user._id, inventory: { $ne: itemId }, [item.currency]: { $gte: item.price } },
    { $inc: { [item.currency]: -item.price }, $push: { inventory: itemId } },
  );
  if (r.modifiedCount === 0) {
    const u = await User.findById(req.user._id);
    if (u?.inventory.includes(itemId)) throw new HttpError(409, 'You already own this item');
    throw new HttpError(402, `Not enough ${item.currency}`);
  }
  await Transaction.create({ user: req.user._id, kind: 'purchase', itemId, [item.currency]: -item.price });
  res.status(201).json({ user: await fresh(req.user._id) });
}));

storeRouter.post('/equip', wrap(async (req, res) => {
  const { itemId } = body.parse(req.body);
  const item = getItem(itemId);
  if (!item) throw new HttpError(404, 'Item not found');
  if (!isEquipSlot(item.type)) throw new HttpError(400, 'This item cannot be equipped');
  if (!FREE_ITEM_IDS.includes(itemId) && !req.user.inventory.includes(itemId)) throw new HttpError(403, 'You do not own this item');
  await User.updateOne({ _id: req.user._id }, { $set: { [`equipped.${item.type}`]: itemId } });
  res.json({ user: await fresh(req.user._id) });
}));
