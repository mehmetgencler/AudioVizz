/**
 * High-performance FFT (Cooley-Tukey Radix-2)
 */

export class FFT {
  private size: number;
  private cosTable: Float32Array;
  private sinTable: Float32Array;
  private window: Float32Array;
  private real: Float32Array;
  private imag: Float32Array;

  constructor(size: number) {
    this.size = size;
    const halfSize = size / 2;
    this.cosTable = new Float32Array(halfSize);
    this.sinTable = new Float32Array(halfSize);
    this.real = new Float32Array(size);
    this.imag = new Float32Array(size);

    for (let i = 0; i < halfSize; i++) {
      const angle = (-2 * Math.PI * i) / size;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }

    // Hann window
    this.window = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      this.window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
    }
  }

  /**
   * Forward Real-to-Complex FFT.
   * Takes input real signal, applies window, computes power spectrum into outMagnitudes (size/2).
   */
  public calculateMagnitudes(input: Float32Array, outMagnitudes: Float32Array): void {
    const N = this.size;
    const real = this.real;
    const imag = this.imag;

    // Apply Hann window
    for (let i = 0; i < N; i++) {
      real[i] = input[i] * this.window[i];
      imag[i] = 0;
    }

    // Bit reversal permutation
    let j = 0;
    for (let i = 0; i < N - 1; i++) {
      if (i < j) {
        const tempR = real[i];
        real[i] = real[j];
        real[j] = tempR;
      }
      let k = N >> 1;
      while (k <= j) {
        j -= k;
        k >>= 1;
      }
      j += k;
    }

    // Butterfly computations
    for (let len = 2; len <= N; len <<= 1) {
      const halfLen = len >> 1;
      const step = N / len;
      for (let i = 0; i < N; i += len) {
        let tableIdx = 0;
        for (let k = 0; k < halfLen; k++) {
          const c = this.cosTable[tableIdx];
          const s = this.sinTable[tableIdx];
          tableIdx += step;

          const uR = real[i + k];
          const uI = imag[i + k];
          const vR = real[i + k + halfLen] * c - imag[i + k + halfLen] * s;
          const vI = real[i + k + halfLen] * s + imag[i + k + halfLen] * c;

          real[i + k] = uR + vR;
          imag[i + k] = uI + vI;
          real[i + k + halfLen] = uR - vR;
          imag[i + k + halfLen] = uI - vI;
        }
      }
    }

    // Magnitude calculation for first N/2 bins
    const halfN = N >> 1;
    for (let i = 0; i < halfN; i++) {
      const r = real[i];
      const im = imag[i];
      outMagnitudes[i] = Math.sqrt(r * r + im * im);
    }
  }
}
