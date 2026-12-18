export class GenerationQueue {
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly recentFingerprints = new Map<string, number>();

  assertNotDuplicate(fingerprint: string): void {
    const lastTs = this.recentFingerprints.get(fingerprint);
    if (lastTs && Date.now() - lastTs < 2500) {
      throw new Error(
        'Soumission identique détectée il y a moins de 2 secondes. Patientez un instant pour éviter un doublon.'
      );
    }
    this.recentFingerprints.set(fingerprint, Date.now());
  }

  registerController(jobId: string, controller: AbortController): void {
    this.activeControllers.set(jobId, controller);
  }

  abortController(jobId: string): boolean {
    const controller = this.activeControllers.get(jobId);
    if (controller) {
      controller.abort();
      return true;
    }
    return false;
  }

  releaseController(jobId: string): void {
    this.activeControllers.delete(jobId);
  }
}
