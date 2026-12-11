const DEV_TEST_FALLBACK_SECRET = 'securerag_dev_only_jwt_secret_not_for_production_use_2026!';

/**
 * Returns the JWT signing/verification secret.
 * Fails closed in production if JWT_SECRET is missing or shorter than 32 characters.
 */
export function getJwtSecret() {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (configured) {
    if (process.env.NODE_ENV === 'production' && configured.length < 32) {
      throw new Error('FATAL SECURITY ERROR: JWT_SECRET must be at least 32 characters in production.');
    }
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL SECURITY ERROR: JWT_SECRET environment variable is required in production.');
  }

  return DEV_TEST_FALLBACK_SECRET;
}

/**
 * Validates mandatory security configuration during production startup.
 */
export function validateProductionSecurityConfig() {
  if (process.env.NODE_ENV === 'production') {
    getJwtSecret();
  }
}
