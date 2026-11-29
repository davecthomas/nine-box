/** True inside Cloud Functions (Cloud Run sets K_SERVICE). */
export const isDeployed = () => !!process.env.K_SERVICE;
