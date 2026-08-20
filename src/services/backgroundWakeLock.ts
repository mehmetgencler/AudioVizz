/**
 * Background Keep-Alive and Screen Wake Lock Manager for Mobile & Safari
 * 
 * Prevents screen auto-lock during rendering and maintains JavaScript execution
 * when Safari or mobile browsers go into background / locked screen state via:
 * 1. Screen Wake Lock API (navigator.wakeLock)
 * 2. Background Web Audio Keep-Alive Channel (prevents iOS Safari execution suspension)
 * 3. MediaSession API state management
 */

import { getAudioContext } from './audioDecoder.ts';

class BackgroundWakeLockManager {
  private wakeLockSentinel: any = null;
  private keepAliveOscillator: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;
  private isActive: boolean = false;
  private originalDocumentTitle: string = '';

  constructor() {
    // Re-acquire wake lock if tab becomes visible again
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (this.isActive && document.visibilityState === 'visible') {
          this.requestScreenWakeLock();
        }
      });
    }
  }

  private async requestScreenWakeLock(): Promise<void> {
    if ('wakeLock' in navigator && (navigator as any).wakeLock) {
      try {
        this.wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
        this.wakeLockSentinel.addEventListener('release', () => {
          this.wakeLockSentinel = null;
        });
      } catch (e) {
        // Wake lock may fail if low battery or permission denied; ignore gracefully
      }
    }
  }

  private startAudioKeepAlive(): void {
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      // Create an inaudible keep-alive oscillator (gain = 0.000001)
      // iOS Safari allows background thread execution as long as an active Web Audio node is running
      this.keepAliveGain = ctx.createGain();
      this.keepAliveGain.gain.setValueAtTime(0.000001, ctx.currentTime);

      this.keepAliveOscillator = ctx.createOscillator();
      this.keepAliveOscillator.type = 'sine';
      this.keepAliveOscillator.frequency.setValueAtTime(440, ctx.currentTime);

      this.keepAliveOscillator.connect(this.keepAliveGain);
      this.keepAliveGain.connect(ctx.destination);
      this.keepAliveOscillator.start();

      // Configure MediaSession for background persistence
      if ('mediaSession' in navigator && navigator.mediaSession) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Rendering Visualizer Video',
          artist: 'Exporting High Quality MP4',
          album: 'Interactive Physics Visualizer',
        });
        navigator.mediaSession.playbackState = 'playing';
      }
    } catch (e) {
      console.warn('Background audio keep-alive could not start:', e);
    }
  }

  /**
   * Activates screen wake lock and background keep-alive audio channel
   */
  public activate(titlePrefix: string = 'Rendering Video...'): void {
    if (this.isActive) return;
    this.isActive = true;

    if (typeof document !== 'undefined') {
      this.originalDocumentTitle = document.title;
      document.title = `[0%] ${titlePrefix}`;
    }

    this.requestScreenWakeLock();
    this.startAudioKeepAlive();
  }

  /**
   * Updates tab title progress indicator
   */
  public updateProgress(percent: number, currentFrame?: number, totalFrames?: number): void {
    if (!this.isActive) return;

    if (typeof document !== 'undefined') {
      document.title = `[${percent}%] Rendering Visualizer Video...`;
    }

    if ('mediaSession' in navigator && navigator.mediaSession) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Rendering MP4 (${percent}%)`,
        artist: totalFrames ? `Frame ${currentFrame || 0} / ${totalFrames}` : 'Exporting Video',
        album: 'Interactive Physics Visualizer',
      });
    }
  }

  /**
   * Releases wake lock and shuts down background keep-alive channel
   */
  public release(): void {
    if (!this.isActive) return;
    this.isActive = false;

    // Release Screen Wake Lock
    if (this.wakeLockSentinel) {
      try {
        this.wakeLockSentinel.release().catch(() => {});
      } catch (e) {}
      this.wakeLockSentinel = null;
    }

    // Stop keep-alive oscillator
    if (this.keepAliveOscillator) {
      try {
        this.keepAliveOscillator.stop();
        this.keepAliveOscillator.disconnect();
      } catch (e) {}
      this.keepAliveOscillator = null;
    }

    if (this.keepAliveGain) {
      try {
        this.keepAliveGain.disconnect();
      } catch (e) {}
      this.keepAliveGain = null;
    }

    // Reset MediaSession
    if ('mediaSession' in navigator && navigator.mediaSession) {
      navigator.mediaSession.playbackState = 'none';
    }

    // Restore original document title
    if (typeof document !== 'undefined' && this.originalDocumentTitle) {
      document.title = this.originalDocumentTitle;
    }
  }
}

export const backgroundWakeLock = new BackgroundWakeLockManager();
