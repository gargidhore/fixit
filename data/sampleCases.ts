export type Vec3 = [number, number, number];

export interface ForensicNode {
  id: string;
  label: string;
  /** Exactly two nodes per case are broken. */
  isBroken: boolean;
  faultSymptom: string;
  simpleAnalogy: string;
  examNotes: string;
  /** Always 3 options. */
  fixOptions: [string, string, string];
  correctFixIndex: 0 | 1 | 2;
  position: Vec3;
}

export interface ForensicLink {
  source: string;
  target: string;
}

export interface ForensicCase {
  id: string;
  title: string;
  subject: string;
  summary: string;
  nodes: ForensicNode[];
  links: ForensicLink[];
}

/* -------------------------------------------------------------------------- */
/*  Case 1: Computer Networks                                                 */
/* -------------------------------------------------------------------------- */

export const networkRoutingCase: ForensicCase = {
  id: 'network-routing',
  title: 'Computer Networks: Broken Packet Routing',
  subject: 'Computer Networks',
  summary:
    'Users can type a web address, but pages time out. Packets leave the client and vanish somewhere between the edge router and the web server. Find the two faulty components.',
  nodes: [
    {
      id: 'client',
      label: 'Client Device',
      isBroken: false,
      faultSymptom:
        'No fault found. The client sends well-formed requests and receives DNS answers normally; it only appears broken because replies never come back.',
      simpleAnalogy:
        'A customer who writes the address on an envelope correctly. If the letter never arrives, the customer is not the problem.',
      examNotes:
        'Always verify the source before blaming the destination. Use ping, traceroute and ipconfig/ifconfig to prove the client stack works. Remember the 4 layers: Application, Transport, Internet, Link.',
      fixOptions: [
        'Reinstall the network adapter driver',
        'Leave it unchanged; it is working as designed',
        'Switch the client from IPv4 to a static IPv6 address',
      ],
      correctFixIndex: 1,
      position: [-6, 0.5, 0],
    },
    {
      id: 'dns',
      label: 'DNS Resolver',
      isBroken: false,
      faultSymptom:
        'No fault found. Domain names resolve to the correct IP address in under 30 ms, so name lookup is healthy.',
      simpleAnalogy:
        'A phone book. It correctly tells you the number; it does not dial the call for you.',
      examNotes:
        'DNS maps names to IPs (UDP port 53, TCP for large responses). Test with nslookup or dig. A working DNS plus failing connection points to routing or filtering, not naming.',
      fixOptions: [
        'Flush the DNS cache on every device in the network',
        'Replace the resolver with a public DNS server',
        'Leave it unchanged; it is working as designed',
      ],
      correctFixIndex: 2,
      position: [-3, 3, -1.5],
    },
    {
      id: 'router',
      label: 'Edge Router',
      isBroken: true,
      faultSymptom:
        'Traceroute bounces between two hops until TTL expires ("Time to live exceeded"). A stale static route sends 10.20.0.0/16 traffic back toward the previous router, creating a routing loop.',
      simpleAnalogy:
        'A traffic officer who points cars toward a road that leads straight back to him. Cars circle the block until they run out of fuel (TTL).',
      examNotes:
        'Routing loops are caused by inconsistent routing tables. TTL decrements at every hop and prevents infinite looping. Routers use longest-prefix match. Check with "show ip route" and fix the next-hop.',
      fixOptions: [
        'Increase the TTL value on all outgoing packets to 255',
        'Replace the stale static route with the correct next-hop toward the firewall',
        'Change the subnet mask on the client to /8',
      ],
      correctFixIndex: 1,
      position: [-2.5, -2, 1.5],
    },
    {
      id: 'firewall',
      label: 'Firewall',
      isBroken: false,
      faultSymptom:
        'No fault found. Logs show it correctly allowing TCP 80/443 and dropping only unsolicited inbound traffic.',
      simpleAnalogy:
        'A security guard with a correct guest list. Guests who never arrive cannot be blamed on the guard.',
      examNotes:
        'Stateful firewalls track connections and allow return traffic automatically. Rules are evaluated top-down; first match wins. Check logs before editing rules.',
      fixOptions: [
        'Disable the firewall temporarily to test connectivity',
        'Add an "allow any any" rule at the top of the rule list',
        'Leave it unchanged; it is working as designed',
      ],
      correctFixIndex: 2,
      position: [1.5, 1.2, 1],
    },
    {
      id: 'loadbalancer',
      label: 'Load Balancer',
      isBroken: true,
      faultSymptom:
        'About 1 in 3 requests time out. Health checks probe the wrong port (8080), so the balancer keeps sending traffic to a backend that is actually down.',
      simpleAnalogy:
        'A receptionist who keeps sending visitors to an office where nobody is home because she checked the wrong door to see if lights were on.',
      examNotes:
        'Load balancers distribute traffic (round robin, least connections) and remove unhealthy backends using health checks. A wrong health-check port or path gives false "healthy" results. Intermittent failures often point here.',
      fixOptions: [
        'Add more backend servers to the pool',
        'Switch the algorithm from round robin to random',
        'Point the health check at the real service port (443) and path',
      ],
      correctFixIndex: 2,
      position: [3, -1.6, -1.5],
    },
    {
      id: 'server',
      label: 'Web Server',
      isBroken: false,
      faultSymptom:
        'No fault found. Direct requests to the server return HTTP 200 in 40 ms, proving the application is healthy.',
      simpleAnalogy:
        'A shop that is open and stocked. If customers cannot reach it, check the roads and signs first.',
      examNotes:
        'Test the server directly (curl to its IP) to isolate it from the network path. HTTP status 200 means success; 5xx means server error; timeouts usually mean network or filtering issues.',
      fixOptions: [
        'Restart the web server process every hour',
        'Leave it unchanged; it is working as designed',
        'Upgrade the server to a larger instance size',
      ],
      correctFixIndex: 1,
      position: [6.2, 0.4, 0.5],
    },
  ],
  links: [
    { source: 'client', target: 'dns' },
    { source: 'client', target: 'router' },
    { source: 'dns', target: 'firewall' },
    { source: 'router', target: 'firewall' },
    { source: 'router', target: 'loadbalancer' },
    { source: 'firewall', target: 'loadbalancer' },
    { source: 'loadbalancer', target: 'server' },
  ],
};

/* -------------------------------------------------------------------------- */
/*  Case 2: Physics                                                           */
/* -------------------------------------------------------------------------- */

export const projectileMotionCase: ForensicCase = {
  id: 'physics-projectile',
  title: 'Physics: 3D Projectile Motion Fault',
  subject: 'Physics',
  summary:
    'A simulated cannonball should arc and land after about 6 seconds. Instead it climbs forever and its path drifts. Two stages of the simulation pipeline are faulty.',
  nodes: [
    {
      id: 'launcher',
      label: 'Launch Parameters',
      isBroken: false,
      faultSymptom:
        'No fault found. Speed 40 m/s at 45 degrees gives vx = vy = 28.3 m/s, which is correct.',
      simpleAnalogy:
        'The kick you give a football. A good kick can still look bad if the rest of the world misbehaves.',
      examNotes:
        'Split velocity into components: vx = v cos(theta), vy = v sin(theta). Range is maximized at 45 degrees in the absence of drag.',
      fixOptions: [
        'Lower the launch angle to 30 degrees',
        'Leave it unchanged; it is working as designed',
        'Double the launch speed to compensate',
      ],
      correctFixIndex: 1,
      position: [-6, -0.5, 0],
    },
    {
      id: 'gravity',
      label: 'Gravity Model',
      isBroken: true,
      faultSymptom:
        'Vertical acceleration is applied as +9.81 m/s^2 instead of -9.81. The projectile speeds up as it rises and never turns around.',
      simpleAnalogy:
        'Like dropping a ball and watching it fall upward, as if the floor were pulling the ceiling toward it.',
      examNotes:
        'Choose a sign convention and keep it: with +y up, a_y = -g. Constant acceleration: y = y0 + vy*t - (1/2) g t^2. At the peak, vy = 0.',
      fixOptions: [
        'Reduce g to 1.62 m/s^2 (the Moon)',
        'Apply drag only to the vertical axis',
        'Set a_y = -9.81 m/s^2 (downward with +y up)',
      ],
      correctFixIndex: 2,
      position: [-3, 2.8, -1.5],
    },
    {
      id: 'drag',
      label: 'Air Drag Force',
      isBroken: false,
      faultSymptom:
        'No fault found. Drag opposes velocity and scales with v^2 as expected, with a small coefficient.',
      simpleAnalogy:
        'Sticking your hand out of a moving car window. The faster you go, the harder the air pushes back.',
      examNotes:
        'F_drag = (1/2) rho Cd A v^2, directed opposite to velocity. Drag lowers range and makes the path asymmetric (steeper descent).',
      fixOptions: [
        'Remove drag entirely to simplify the model',
        'Make drag proportional to the position instead of velocity',
        'Leave it unchanged; it is working as designed',
      ],
      correctFixIndex: 2,
      position: [-2.5, -2.4, 1.5],
    },
    {
      id: 'integrator',
      label: 'Time-Step Integrator',
      isBroken: true,
      faultSymptom:
        'With dt = 0.5 s and explicit Euler, position error accumulates each step and total energy slowly grows, bending the path away from the true parabola.',
      simpleAnalogy:
        'Navigating by looking at the map once every 30 minutes. You travel in straight lines between checks and drift off the real road.',
      examNotes:
        'Numerical integration trades accuracy for step size. Smaller dt reduces error. Semi-implicit Euler or Verlet conserve energy better than explicit Euler. Use dt around 1/60 s for real-time simulations.',
      fixOptions: [
        'Reduce dt to about 1/120 s and use semi-implicit (symplectic) Euler',
        'Increase dt to 1 s so fewer steps are computed',
        'Round all positions to whole meters each step',
      ],
      correctFixIndex: 0,
      position: [1.2, 0.8, 1],
    },
    {
      id: 'collision',
      label: 'Ground Collision',
      isBroken: false,
      faultSymptom:
        'No fault found. When y <= 0 the projectile stops or bounces with the expected restitution. It only seems idle because the projectile never descends.',
      simpleAnalogy:
        'The floor of a room. It works fine; the ball just never comes down to meet it.',
      examNotes:
        'Collision response uses coefficient of restitution e = v_after / v_before. Time of flight on level ground: T = 2 vy / g.',
      fixOptions: [
        'Move the ground plane higher up in the scene',
        'Leave it unchanged; it is working as designed',
        'Make the ground check run only once per second',
      ],
      correctFixIndex: 1,
      position: [4, -1.8, -1.5],
    },
    {
      id: 'renderer',
      label: 'Trajectory Plot',
      isBroken: false,
      faultSymptom:
        'No fault found. It draws exactly the positions it receives; the wrong curve is a symptom of upstream data.',
      simpleAnalogy:
        'A photographer. A bad scene is not the camera\'s fault.',
      examNotes:
        'Distinguish between a visualization bug and a model bug by checking raw numbers (e.g., print y(t)) before touching the plot code.',
      fixOptions: [
        'Flip the plot\'s Y axis to hide the problem',
        'Smooth the curve with a moving average',
        'Leave it unchanged; it is working as designed',
      ],
      correctFixIndex: 2,
      position: [6.2, 0.6, 0.5],
    },
  ],
  links: [
    { source: 'launcher', target: 'gravity' },
    { source: 'launcher', target: 'drag' },
    { source: 'gravity', target: 'integrator' },
    { source: 'drag', target: 'integrator' },
    { source: 'integrator', target: 'collision' },
    { source: 'integrator', target: 'renderer' },
    { source: 'collision', target: 'renderer' },
  ],
};

export const sampleCases: ForensicCase[] = [networkRoutingCase, projectileMotionCase];

export default sampleCases;
