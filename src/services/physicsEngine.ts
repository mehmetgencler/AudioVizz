import { FREQUENCY_BANDS, PhysicsBall, SpawnEvent, SimulationBounds } from '../types/physics.ts';

/**
 * Calculates initial spawn position and velocity vector for a given frequency band.
 */
export function getSpawnInitialState(
  bandIndex: number,
  seed: number,
  bounds: SimulationBounds,
  customLifetimes?: number[]
): { x: number; y: number; vx: number; vy: number; radius: number; mass: number; lifetime: number; color: string; borderColor: string } {
  const config = FREQUENCY_BANDS[bandIndex];
  const { width, height } = bounds;
  const radius = config.radius;
  const speed = config.speed;
  const lifetime = customLifetimes && customLifetimes[bandIndex] !== undefined
    ? customLifetimes[bandIndex]
    : config.lifetime;
  const mass = radius * radius; // Mass proportional to area

  // Base spawn coordinates right at / just inside the designated edge
  let x = 0;
  let y = 0;
  let baseAngle = 0; // in radians: 0 is right, Math.PI/2 is down, Math.PI is left, -Math.PI/2 is up

  // Angular variation: controlled +/- 20 degrees
  const angleVariation = (seed - 0.5) * (Math.PI / 4.5);

  switch (config.spawnPosition) {
    case 'upper-left':
      // Upper edge, left side -> Launch generally downward-right (e.g. 60 deg)
      x = width * 0.12;
      y = radius + 6;
      baseAngle = Math.PI * 0.35 + angleVariation;
      break;

    case 'upper-right':
      // Upper edge, right side -> Launch generally downward-left (e.g. 120 deg)
      x = width * 0.88;
      y = radius + 6;
      baseAngle = Math.PI * 0.65 + angleVariation;
      break;

    case 'left-center':
      // Left edge, vertically centered -> Launch generally rightward (0 deg)
      x = radius + 6;
      y = height * 0.5;
      baseAngle = 0 + angleVariation;
      break;

    case 'right-center':
      // Right edge, vertically centered -> Launch generally leftward (180 deg)
      x = width - radius - 6;
      y = height * 0.5;
      baseAngle = Math.PI + angleVariation;
      break;

    case 'lower-left':
      // Lower edge, left side -> Launch generally upward-right (-60 deg)
      x = width * 0.12;
      y = height - radius - 6;
      baseAngle = -Math.PI * 0.35 + angleVariation;
      break;

    case 'lower-right':
      // Lower edge, right side -> Launch generally upward-left (-120 deg)
      x = width * 0.88;
      y = height - radius - 6;
      baseAngle = -Math.PI * 0.65 + angleVariation;
      break;
  }

  const vx = Math.cos(baseAngle) * speed;
  const vy = Math.sin(baseAngle) * speed;

  return {
    x,
    y,
    vx,
    vy,
    radius,
    mass,
    lifetime,
    color: config.color,
    borderColor: config.borderColor,
  };
}

export class PhysicsSimulation {
  private balls: PhysicsBall[] = [];
  private bounds: SimulationBounds;
  private nextBallId = 1;
  private nextEventIndex = 0;
  private events: SpawnEvent[] = [];
  private lifetimes?: number[];
  public currentTime = 0;

  constructor(bounds: SimulationBounds, events: SpawnEvent[] = [], lifetimes?: number[]) {
    this.bounds = bounds;
    this.events = events;
    this.lifetimes = lifetimes;
  }

  public reset(events?: SpawnEvent[]): void {
    this.balls = [];
    this.nextBallId = 1;
    this.nextEventIndex = 0;
    this.currentTime = 0;
    if (events) {
      this.events = events;
    }
  }

  public setBounds(bounds: SimulationBounds): void {
    this.bounds = bounds;
  }

  public setEvents(events: SpawnEvent[]): void {
    this.events = events;
    this.nextEventIndex = 0;
  }

  public setLifetimes(lifetimes?: number[]): void {
    this.lifetimes = lifetimes;
  }

  public getActiveBalls(): readonly PhysicsBall[] {
    return this.balls;
  }

  /**
   * Fast-forward simulation to an exact target time deterministically.
   */
  public simulateToTime(targetTime: number, dt: number = 1 / 60): void {
    if (targetTime < this.currentTime) {
      // Seek backwards: reset and simulate forward
      this.reset();
    }

    // Maximum safe time step to avoid freeze on large jump
    const maxSubSteps = 3000;
    let steps = 0;
    while (this.currentTime < targetTime && steps < maxSubSteps) {
      const stepDt = Math.min(dt, targetTime - this.currentTime);
      if (stepDt <= 0.00001) break;
      this.step(stepDt);
      steps++;
    }
  }

  /**
   * Advances the simulation by dt seconds with sub-stepping for precision.
   */
  public step(dt: number): void {
    if (dt <= 0) return;

    const targetTime = this.currentTime + dt;

    // Process all spawn events occurring within [currentTime, targetTime]
    while (this.nextEventIndex < this.events.length) {
      const ev = this.events[this.nextEventIndex];
      if (ev.time <= targetTime) {
        // Spawn ball
        const init = getSpawnInitialState(ev.bandIndex, ev.seed, this.bounds, this.lifetimes);
        // Position offset for time delta between spawn time and target time
        const spawnDt = Math.max(0, targetTime - ev.time);
        this.balls.push({
          id: this.nextBallId++,
          bandIndex: ev.bandIndex,
          x: init.x + init.vx * spawnDt,
          y: init.y + init.vy * spawnDt,
          vx: init.vx,
          vy: init.vy,
          radius: init.radius,
          mass: init.mass,
          spawnTime: ev.time,
          lifetime: init.lifetime,
          color: init.color,
          borderColor: init.borderColor,
        });
        this.nextEventIndex++;
      } else {
        break;
      }
    }

    this.currentTime = targetTime;

    // Despawn expired balls
    this.balls = this.balls.filter((ball) => {
      return this.currentTime - ball.spawnTime < ball.lifetime;
    });

    // Sub-stepping for collision physics (3 substeps per frame ensures smooth high-speed bounces)
    const subSteps = 3;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.physicsSubStep(subDt);
    }
  }

  private physicsSubStep(dt: number): void {
    const { width, height } = this.bounds;
    const count = this.balls.length;
    const restitution = 0.98; // High elasticity bounce

    // 1. Update ball positions and boundary collisions
    for (let i = 0; i < count; i++) {
      const b = this.balls[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Left boundary
      if (b.x - b.radius < 0) {
        b.x = b.radius;
        b.vx = Math.abs(b.vx) * restitution;
      }
      // Right boundary
      else if (b.x + b.radius > width) {
        b.x = width - b.radius;
        b.vx = -Math.abs(b.vx) * restitution;
      }

      // Top boundary
      if (b.y - b.radius < 0) {
        b.y = b.radius;
        b.vy = Math.abs(b.vy) * restitution;
      }
      // Bottom boundary
      else if (b.y + b.radius > height) {
        b.y = height - b.radius;
        b.vy = -Math.abs(b.vy) * restitution;
      }
    }

    // 2. Ball-to-ball elastic 2D collision detection and momentum exchange
    for (let i = 0; i < count; i++) {
      const b1 = this.balls[i];
      for (let j = i + 1; j < count; j++) {
        const b2 = this.balls[j];

        const dx = b2.x - b1.x;
        const dy = b2.y - b1.y;
        const distSq = dx * dx + dy * dy;
        const minDist = b1.radius + b2.radius;

        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          // Normal vector from b1 to b2
          const nx = dx / dist;
          const ny = dy / dist;

          // Positional correction to resolve overlap
          const overlap = minDist - dist;
          const totalMass = b1.mass + b2.mass;
          const m1Ratio = b2.mass / totalMass;
          const m2Ratio = b1.mass / totalMass;

          b1.x -= nx * overlap * m1Ratio;
          b1.y -= ny * overlap * m1Ratio;
          b2.x += nx * overlap * m2Ratio;
          b2.y += ny * overlap * m2Ratio;

          // Relative velocity
          const rvx = b2.vx - b1.vx;
          const rvy = b2.vy - b1.vy;

          // Velocity along normal
          const velAlongNormal = rvx * nx + rvy * ny;

          // Do not resolve if velocities are separating
          if (velAlongNormal < 0) {
            // Impulse scalar for elastic collision
            const impulse = (-(1 + restitution) * velAlongNormal) / (1 / b1.mass + 1 / b2.mass);

            const impulseX = impulse * nx;
            const impulseY = impulse * ny;

            b1.vx -= impulseX / b1.mass;
            b1.vy -= impulseY / b1.mass;
            b2.vx += impulseX / b2.mass;
            b2.vy += impulseY / b2.mass;
          }
        }
      }
    }
  }
}
