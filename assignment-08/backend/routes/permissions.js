const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { fail, detail, queryErrors, permissionView } = require("../utils/http");

const router = express.Router();
router.use(authenticate);
router.get("/", requirePermission("permissions:read"), async (req, res) => {
  const details = queryErrors(req.query, ["resource"]);
  if (req.query.resource !== undefined && (typeof req.query.resource !== "string" || !/^[a-z][a-z0-9-]*$/.test(req.query.resource))) details.push(detail("resource", "INVALID_VALUE", "resource phải là tên tài nguyên hợp lệ."));
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  const filter = req.query.resource ? { resource: req.query.resource } : {};
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 });
  res.json({ data: permissions.map(permissionView), meta: { totalItems: permissions.length } });
});

module.exports = router;
