import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { HttpError } from '../lib/errors';
import { AvatarImage } from '../models/AvatarImage';
import { wrap } from './helpers';

/** Public profile pictures: shown to everyone in a game, so no sign-in is needed to fetch one. Mounted at /api/avatars. */
export const avatarsRouter = Router();

avatarsRouter.get('/:userId', wrap(async (req, res) => {
  const id = String(req.params.userId);
  const img = isValidObjectId(id) ? await AvatarImage.findOne({ user: id }).select('contentType data') : null;
  if (!img) throw new HttpError(404, 'No picture');
  res.setHeader('Content-Type', img.contentType);
  // The page asks for ?v=<version>, so a changed picture has a new address and the old one can be cached for good.
  res.setHeader('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  // The site and the API are different origins; allow the site's pages to display the picture.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-site');
  res.send(img.data);
}));
