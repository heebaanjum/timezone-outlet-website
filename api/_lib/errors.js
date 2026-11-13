// UserError: the customer can fix it (shown as-is, optionally per field).
// ConfigError: a service isn't set up yet (names the missing setting, never its value).
class UserError extends Error {
  constructor(message, fields) {
    super(message);
    this.name = 'UserError';
    this.status = 422;
    this.fields = fields || null;
  }
}

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
    this.status = 503;
  }
}

function sendError(res, err, context) {
  if (err instanceof UserError) {
    const body = { error: err.message };
    if (err.fields) body.fields = err.fields;
    return res.status(err.status).json(body);
  }
  console.error(`[${context}]`, err);
  if (err instanceof ConfigError) {
    return res.status(503).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Something went wrong on our side. Please try again in a moment.' });
}

module.exports = { UserError, ConfigError, sendError };
