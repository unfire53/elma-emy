"""Reduced APW fall with weak out-of-plane response and four-corner contact.

Visual calibration adds an effective angular-response scale and an optional
one-shot smooth air-torque pulse for the flip. These are authored approximations.
The APW x/z translation and primary pitch remain the dominant motion. Small
roll/yaw responses are a visual reduced-order approximation, not a validated
six-DOF aerodynamic model. All secondary forces depend on air-relative velocity
and attitude. The optional flip pulse is authored; there is no landing attraction.
"""
from math import sin, cos, sqrt, pi, atan2, exp

WIDTH=.21
RATIO=1750/2480
HALF=WIDTH/2
DT=1/1200
INERTIA=1.1
GRAVITY=3.3281385281385276
SPEED=sqrt(GRAVITY*INERTIA*HALF)
MU1,MU2=1.25,.25


def add(a,b): return [x+y for x,y in zip(a,b)]
def scale(a,s): return [x*s for x in a]
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
def mul(a,b):
 w,x,y,z=a;v,i,j,k=b
 return [w*v-x*i-y*j-z*k,w*i+x*v+y*k-z*j,w*j-x*k+y*v+z*i,w*k+x*j-y*i+z*v]
def conj(q): return [q[0],-q[1],-q[2],-q[3]]
def rotate(q,v): return mul(mul(q,[0,*v]),conj(q))[1:]
def unit(q): return scale(q,1/sqrt(dot(q,q)))
def attitude(theta,roll,yaw):
 return mul(mul([cos(yaw/2),0,0,sin(yaw/2)],[cos(theta/2),0,-sin(theta/2),0]),[cos(roll/2),sin(roll/2),0,0])
def derivative(s, inertia=INERTIA, mu1=MU1, mu2=MU2, angular_scale=1):
 u,v,theta,omega,_,_=s
 speed=max(1e-9,sqrt(u*u+v*v))
 circulation=2/pi*(-1.2*u*v/speed+pi*omega)
 drag=(1.4-(u*u-v*v)/(speed*speed))*speed/pi
 return [((inertia+1)*omega*v-circulation*v-sin(theta)-drag*u)/inertia,
 (-inertia*omega*u+circulation*u-cos(theta)-drag*v)/(inertia+1),omega,
 4*(-u*v-(mu1+mu2*abs(omega))*omega)/((inertia+.5)*angular_scale),u*cos(theta)-v*sin(theta),u*sin(theta)+v*cos(theta)]
def rk4(s,h, inertia=INERTIA, mu1=MU1, mu2=MU2, angular_scale=1):
 a=derivative(s,inertia,mu1,mu2,angular_scale);b=derivative(add(s,scale(a,h/2)),inertia,mu1,mu2,angular_scale);c=derivative(add(s,scale(b,h/2)),inertia,mu1,mu2,angular_scale);d=derivative(add(s,scale(c,h)),inertia,mu1,mu2,angular_scale)
 return [v+h*(aa+2*bb+2*cc+dd)/6 for v,aa,bb,cc,dd in zip(s,a,b,c,d)]


def simulate(axis=0, inertia=INERTIA, mu1=MU1, mu2=MU2, tilt=.20, spin=.015, angular_scale=1, turn_impulse=0, horizontal_drag=0):
 half=sqrt((HALF*cos(axis))**2+(HALF*RATIO*sin(axis))**2)
 speed_scale=sqrt(GRAVITY*inertia*half)
 axis_q=[cos(axis/2),0,0,sin(axis/2)]
 def orient(theta,roll,yaw): return mul(mul(axis_q,attitude(theta,roll,yaw)),conj(axis_q))
 mass=.0065
 moments=[mass*(WIDTH*RATIO)**2/12,mass*WIDTH**2/12,mass*(WIDTH**2+(WIDTH*RATIO)**2)/12]
 corners=[[x,y,0] for x in [-HALF,HALF] for y in [-HALF*RATIO,HALF*RATIO]]
 def inverse_inertia(q,v):
  local=rotate(conj(q),v)
  return rotate(q,[v/i for v,i in zip(local,moments)])
 s=[-.01,0,tilt,spin,0,2.5/half]
 side_pos=side_vel=0
 pos=[0,0,2.5];vel=[0,0,0];angular=[0,0,0]
 roll=.045;roll_rate=-.025;yaw=0;yaw_rate=.025
 q=orient(s[2],roll,yaw)
 touched=False;hit=None;sleep=0;bend=bend_v=0;frames=[];turn_started=None
 ground=.00015
 for step in range(18000):
  time=step*DT
  if not touched:
   previous=q
   s=rk4(s,DT*speed_scale/half,inertia,mu1,mu2,angular_scale)
   if turn_impulse and s[5]*half<1.15 and turn_started is None:turn_started=time
   if turn_started is not None:
    phase=(time-turn_started)/.8
    if 0<phase<1:s[3]+=turn_impulse*sin(pi*phase)**2*DT*half/speed_scale
   u,v,theta,spin,xx,zz=s
   if horizontal_drag:
    wx=(u*cos(theta)-v*sin(theta))*exp(-horizontal_drag*DT)
    wz=u*sin(theta)+v*cos(theta)
    u=wx*cos(theta)+wz*sin(theta);v=-wx*sin(theta)+wz*cos(theta);s[0]=u;s[1]=v
   main_pos=xx*half;main_vel=speed_scale*(u*cos(theta)-v*sin(theta))
   vertical_vel=speed_scale*(u*sin(theta)+v*cos(theta))
   omega=spin*speed_scale/half
   # Weak cross-flow response of the finite card. Initial release asymmetry
   # excites damped roll; the changing primary glide feeds back through airflow.
   relative=[main_vel,side_vel-.025,vertical_vel]
   sideslip=atan2(relative[1],sqrt(relative[0]**2+relative[2]**2)+.2)
   roll_acc=-8*roll-3.1*roll_rate-1.4*sideslip+.10*omega*relative[0]
   yaw_acc=-1.8*yaw_rate-.35*sideslip+.32*roll*omega
   roll_rate+=roll_acc*DT;roll+=roll_rate*DT
   yaw_rate+=yaw_acc*DT;yaw+=yaw_rate*DT
   q=orient(theta,roll,yaw)
   normal=rotate(attitude(theta,roll,yaw),[0,0,1]);vn=dot(relative,normal)
   side_vel+=(-2.8*vn*abs(vn)*normal[1]-.8*relative[1])*DT
   side_pos+=side_vel*DT
   pos=rotate(axis_q,[main_pos,side_pos,zz*half])
   vel=rotate(axis_q,[main_vel,side_vel,vertical_vel])
   dq=mul(q,conj(previous));angular=scale(dq[1:],2/DT)
   target_bend=min(.0011,abs(v*speed_scale)**2*.0014)
   if min(pos[2]+rotate(q,c)[2] for c in corners)<=ground:
    touched=True;hit=time
  if touched:
   target_bend=0
   # Keep normal air drag after first contact; solve a 3D rigid card, four
   # corners, normal impulses and Coulomb friction in two tangential directions.
   normal=rotate(q,[0,0,1]);vn=dot(vel,normal)
   vel=add(vel,scale(normal,-2.8*vn*abs(vn)*DT));vel[2]-=GRAVITY*DT
   if horizontal_drag:vel[0]*=exp(-horizontal_drag*DT);vel[1]*=exp(-horizontal_drag*DT)
   pos=add(pos,scale(vel,DT))
   q=unit(add(q,scale(mul([0,*angular],q),DT/2)))
   for _ in range(10):
    for corner in corners:
     r=rotate(q,corner)
     if pos[2]+r[2]>ground+.00008: continue
     cv=add(vel,cross(angular,r))
     if cv[2]>=0:continue
     n=[0,0,1];rxn=cross(r,n)
     effective=1/mass+dot(rxn,inverse_inertia(q,rxn))
     restitution=.015 if cv[2]<-.1 else 0
     j=-(1+restitution)*cv[2]/effective
     impulse=[0,0,j]
     vel=add(vel,scale(impulse,1/mass));angular=add(angular,inverse_inertia(q,cross(r,impulse)))
     cv=add(vel,cross(angular,r));t=[cv[0],cv[1],0];speed=sqrt(dot(t,t))
     if speed>1e-10:
      t=scale(t,1/speed);rxt=cross(r,t)
      friction=min(.48*j,speed/(1/mass+dot(rxt,inverse_inertia(q,rxt))))
      impulse=scale(t,-friction)
      vel=add(vel,scale(impulse,1/mass));angular=add(angular,inverse_inertia(q,cross(r,impulse)))
    low=min(pos[2]+rotate(q,c)[2] for c in corners)
    if low<ground:pos[2]+=ground-low
   angular=scale(angular,.9995)
   stable=sqrt(dot(vel,vel))<.006 and sqrt(dot(angular,angular))<.025
   sleep=sleep+DT if stable else 0
  bend_v+=(24**2*(target_bend-bend)-2*.85*24*bend_v)*DT;bend+=bend_v*DT
  if step%20==0:
   frames.append({'time':time,'position':pos[:],'quaternion':q[:],'velocity':vel[:],'angularVelocity':angular[:],'theta':s[2],'roll':roll,'yaw':yaw,'bend':bend,'contact':touched})
  if touched and sleep>.22:break
 if not touched or sleep<=.22:raise RuntimeError('Candidate did not settle')
 # Constant placement for the whole clip. Retain the final yaw so contact never
 # performs a late twist toward an assigned landing angle.
 end=frames[-1]
 endpos=end['position'][:]
 final_yaw=atan2(2*(q[0]*q[3]+q[1]*q[2]),1-2*(q[2]**2+q[3]**2))
 inverse_yaw=[cos(final_yaw/2),0,0,-sin(final_yaw/2)]
 for f in frames:
  f['position']=rotate(inverse_yaw,[f['position'][0]-endpos[0],f['position'][1]-endpos[1],f['position'][2]-endpos[2]])
  f['quaternion']=mul(inverse_yaw,f['quaternion'])
 front_up=rotate(frames[-1]['quaternion'],[0,0,1])[2]>0
 resting=[1,0,0,0] if front_up else [0,1,0,0]
 # Solver sleep is below a pixel. Store its fully resting limit, never a
 # visible keyed landing correction, followed by a 0.2-second quiet tail.
 for i in range(12):
  frames.append({**frames[-1],'time':end['time']+(i+1)/60,'position':[0,0,0],'quaternion':resting[:],'velocity':[0,0,0],'angularVelocity':[0,0,0],'bend':0})
 return frames,hit

if __name__=='__main__':
 import json
 frames,hit=simulate();air=[f for f in frames if not f['contact']]
 print(json.dumps({'contactTime':hit,'duration':frames[-1]['time'],'tiltDegrees':max(abs(f['theta']) for f in air)*180/pi,'rollDegrees':max(abs(f['roll']) for f in air)*180/pi,'yawDegrees':max(abs(f['yaw']) for f in air)*180/pi,'sideDrift':max(f['position'][1] for f in air)-min(f['position'][1] for f in air),'upwardSpeed':max(f['velocity'][2] for f in air)},indent=2))
