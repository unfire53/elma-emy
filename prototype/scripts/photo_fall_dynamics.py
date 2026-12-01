"""Offline coupled falling-card dynamics and planar ground contact.

Air model: Andersen, Pesavento & Wang (JFM 541, 2005), equations
(5.1)-(5.3), (4.7)-(4.9), thin-plate approximation. We calibrate one
length/time scale for the visual study, not measured photographic stock.
The state is body-frame velocity, tilt, angular velocity, and world position.
Ground contact switches to a planar rigid body with normal/friction impulses.
"""
from math import sin, cos, sqrt, pi

WIDTH = .21
HALF = WIDTH / 2
SPEED = .62
DT = 1 / 1200
GRAVITY = SPEED * SPEED / (1.1 * HALF)
MU1, MU2 = 1.25, .25


def derivative(s, inertia):
    u, v, theta, omega, _, _ = s
    speed = max(1e-9, sqrt(u * u + v * v))
    circulation = 2 / pi * (-1.2 * u * v / speed + pi * omega)
    drag = (1.4 - (u * u - v * v) / (speed * speed)) * speed / pi
    return [( (inertia + 1) * omega * v - circulation * v - sin(theta) - drag * u) / inertia,
            (-inertia * omega * u + circulation * u - cos(theta) - drag * v) / (inertia + 1),
            omega,
            4 * (-u * v - (MU1 + MU2 * abs(omega)) * omega) / (inertia + .5),
            u * cos(theta) - v * sin(theta),
            u * sin(theta) + v * cos(theta)]


def rk4(s, step, inertia):
    a = derivative(s, inertia)
    b = derivative([v + step * d / 2 for v, d in zip(s, a)], inertia)
    c = derivative([v + step * d / 2 for v, d in zip(s, b)], inertia)
    d = derivative([v + step * q for v, q in zip(s, c)], inertia)
    return [v + step * (aa + 2 * bb + 2 * cc + dd) / 6
            for v, aa, bb, cc, dd in zip(s, a, b, c, d)]


def simulate(inertia=1.1, initial_tilt=.26, initial_spin=.02, initial_u=0, release=2.5):
    s = [initial_u, 0, initial_tilt, initial_spin, 0, release / HALF]
    frames = []
    touched = False
    contact_time = None
    sleep = 0
    # A 210g/m² photograph. Its planar inertia is used for contact impulses.
    mass = .0065
    moment = mass * WIDTH * WIDTH / 12
    ground = .00015
    x = z = vx = vz = theta = omega = 0
    bend = bend_v = 0
    for step in range(1200 * 15):
        time = step * DT
        if not touched:
            s = rk4(s, DT * SPEED / HALF, inertia)
            u, v, theta, spin, xx, zz = s
            x, z = xx * HALF, zz * HALF
            vx = SPEED * (u * cos(theta) - v * sin(theta))
            vz = SPEED * (u * sin(theta) + v * cos(theta))
            omega = spin * SPEED / HALF
            # Small elastic bow follows normal air speed through a damped
            # response, rather than being keyed to the left/right swing.
            target_bend = min(.0011, abs(v * SPEED) ** 2 * .0014)
            if z - HALF * abs(sin(theta)) <= ground:
                touched = True
                contact_time = time
        if touched:
            target_bend = 0
            # Gravity and impulses determine the landing; no angle-to-zero
            # animation and no attraction toward an assigned X position.
            vz -= GRAVITY * DT
            x += vx * DT
            z += vz * DT
            theta += omega * DT
            endpoints = [-HALF, HALF]
            for _ in range(8):
                for endpoint in endpoints:
                    rx, rz = endpoint * cos(theta), endpoint * sin(theta)
                    separation = z + rz - ground
                    if separation < .00008:
                        normal_speed = vz + omega * rx
                        if normal_speed < 0:
                            restitution = .025 if normal_speed < -.10 else 0
                            impulse = -(1 + restitution) * normal_speed / (1 / mass + rx * rx / moment)
                            vz += impulse / mass
                            omega += rx * impulse / moment
                            tangent_speed = vx - omega * rz
                            friction = -tangent_speed / (1 / mass + rz * rz / moment)
                            friction = max(-.48 * impulse, min(.48 * impulse, friction))
                            vx += friction / mass
                            omega -= rz * friction / moment
                penetration = ground - (z - HALF * abs(sin(theta)))
                if penetration > 0:
                    z += penetration
            omega *= .9995
            stable = abs(vx) < .003 and abs(vz) < .004 and abs(omega) < .025
            sleep = sleep + DT if stable else 0
        bend_v += (24 ** 2 * (target_bend - bend) - 2 * .85 * 24 * bend_v) * DT
        bend += bend_v * DT
        if step % 20 == 0:
            frames.append({'time': time, 'x': x, 'z': z, 'theta': theta, 'vx': vx, 'vz': vz,
                           'omega': omega, 'bend': bend, 'contact': touched})
        if touched and sleep > .22:
            break
    if not touched or sleep <= .22:
        raise RuntimeError('Photo did not reach a stable contact state')
    # End-state translation is applied to the entire clip, not progressively.
    # This lets a simulated fall be placed on the desk without steering it.
    end = frames[-1]
    end_x, end_z = end['x'], end['z']
    for frame in frames:
        frame['x'] -= end_x
        frame['z'] -= end_z
    return frames, contact_time


if __name__ == '__main__':
    for config in [(1.1,.35,0,0), (1.06,-.48,.03,.04), (1.14,.22,-.04,-.03)]:
        frames, hit = simulate(*config)
        angles = [f['theta'] for f in frames if not f['contact']]
        down = [-f['vz'] for f in frames if not f['contact']]
        reversals = sum(a * b < 0 for a, b in zip(angles, angles[1:]))
        print({'config':config, 'duration':frames[-1]['time'], 'hit':hit,
               'tilt':(min(angles),max(angles)), 'speed':(min(down),max(down)),
               'reversals':reversals,'drift':(min(f['x'] for f in frames),max(f['x'] for f in frames))})
