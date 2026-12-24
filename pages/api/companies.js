import { route } from '../../lib/api';
import { listCompanies, setCompanyColor } from '../../lib/companies';

// GET /api/companies?q=zee  ->  [{ name, color, guests, stays }]  (A to Z)
async function list(req, res) {
  res.status(200).json(await listCompanies(req.query.q));
}

// PATCH /api/companies { name, color }  color null = no preset colour
async function patch(req, res) {
  res.status(200).json(await setCompanyColor(req.body?.name, req.body?.color));
}

export default route({ GET: list, PATCH: patch });
