import { randomUUID } from 'node:crypto';
import { HttpError, route } from '../../lib/api';
import { MAX_VIEWS, cleanView, loadViews, saveViews } from '../../lib/savedViews';

// GET /api/views?page=bookings
async function get(req, res) {
  const all = await loadViews();
  const page = req.query.page;
  res.status(200).json(page ? all.filter((v) => v.page === page) : all);
}

// POST /api/views { page, name, params }: add a view (a view with the same name on that page is replaced).
async function post(req, res) {
  const view = cleanView(req.body);
  const all = await loadViews();
  const same = all.find((v) => v.page === view.page && v.name.toLowerCase() === view.name.toLowerCase());
  const next = same
    ? all.map((v) => (v.id === same.id ? { ...v, ...view } : v))
    : [...all, { id: randomUUID(), ...view }];
  if (next.length > MAX_VIEWS) throw new HttpError(400, `You can keep up to ${MAX_VIEWS} views. Delete one first.`);
  await saveViews(next);
  res.status(201).json(next.filter((v) => v.page === view.page));
}

// PATCH /api/views { id, name }: rename.  DELETE /api/views?id=...
async function patch(req, res) {
  const { id, name } = req.body ?? {};
  const label = String(name ?? '').trim().slice(0, 40);
  if (!label) throw new HttpError(400, 'Give the view a name');
  const all = await loadViews();
  if (!all.some((v) => v.id === id)) throw new HttpError(404, 'View not found');
  const next = all.map((v) => (v.id === id ? { ...v, name: label } : v));
  await saveViews(next);
  res.status(200).json(next);
}

async function del(req, res) {
  const id = req.query.id;
  const all = await loadViews();
  const next = all.filter((v) => v.id !== id);
  if (next.length === all.length) throw new HttpError(404, 'View not found');
  await saveViews(next);
  res.status(200).json(next);
}

export default route({ GET: get, POST: post, PATCH: patch, DELETE: del });
