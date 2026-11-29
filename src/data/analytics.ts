const measurementId = import.meta.env.PUBLIC_GA_MEASUREMENT_ID?.trim();

if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
  throw new Error('PUBLIC_GA_MEASUREMENT_ID must be a GA4 measurement ID in the form G-XXXXXXXXXX.');
}

export { measurementId };
