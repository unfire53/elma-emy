"""APW 2005 section 5.2 reference experiment. Independent of the photo solvers.

Equations (5.1)-(5.3), (4.7)-(4.9); no wind, weak-3D extension, bend, contact
solver or playback retiming. Initial conditions and dimensional display scale
are specified here; this is not a digitized reproduction of Figure 3.
"""
from math import sin, cos, hypot, pi, sqrt, isfinite
from pathlib import Path
import json

CT, CR, A, B, MU1, MU2 = 1.2, pi, 1.4, 1.0, .2, .2
HALF, HEIGHT, G, DT, FPS = .105, 2.5, 9.81, 1/2400, 60

def derivative(s, inertia):
    u,v,theta,omega,x,z=s
    speed=max(hypot(u,v),1e-12)
    circulation=2/pi*(-CT*u*v/speed+CR*omega)
    drag=(A-B*(u*u-v*v)/(speed*speed))*speed/pi
    return [((inertia+1)*omega*v-circulation*v-sin(theta)-drag*u)/inertia,
            (-inertia*omega*u+circulation*u-cos(theta)-drag*v)/(inertia+1),
            omega,4*(-u*v-(MU1+MU2*abs(omega))*omega)/(inertia+.5),
            u*cos(theta)-v*sin(theta),u*sin(theta)+v*cos(theta)]

def rk4(s,h,inertia):
    a=derivative(s,inertia)
    b=derivative([v+h*d/2 for v,d in zip(s,a)],inertia)
    c=derivative([v+h*d/2 for v,d in zip(s,b)],inertia)
    d=derivative([v+h*q for v,q in zip(s,c)],inertia)
    return [v+h*(aa+2*bb+2*cc+dd)/6 for v,aa,bb,cc,dd in zip(s,a,b,c,d)]

def simulate(inertia,dt=DT):
    velocity_scale=sqrt(G*inertia*HALF)
    h=dt*velocity_scale/HALF
    s=[0,0,.2,0,0,HEIGHT/HALF]
    def frame(time,state):
        u,v,theta,omega,x,z=state
        return [time,x*HALF,z*HALF,theta,
                velocity_scale*(u*cos(theta)-v*sin(theta)),
                velocity_scale*(u*sin(theta)+v*cos(theta)),omega*velocity_scale/HALF]
    def gap(state):return HALF*(state[5]-abs(sin(state[2])))
    frames=[frame(0,s)]
    every=round(1/(FPS*dt))
    for step in range(round(20/dt)):
        previous=s;s=rk4(s,h,inertia);time=(step+1)*dt
        if not all(isfinite(v) for v in s):raise ValueError('Non-finite reference state')
        if gap(s)<=0:
            lo,hi=0.,1.
            for _ in range(35):
                mid=(lo+hi)/2
                if gap(rk4(previous,h*mid,inertia))>0:lo=mid
                else:hi=mid
            s=rk4(previous,h*hi,inertia);time=(step+hi)*dt
            frames.append(frame(time,s));break
        if (step+1)%every==0:frames.append(frame(time,s))
    else:raise ValueError('Reference did not reach table')
    end_x=frames[-1][1]
    for f in frames:f[1]-=end_x
    return {'name':'flutter' if inertia==1.1 else 'tumble','inertia':inertia,
            'velocityScale':velocity_scale,'contactTime':time,'frames':frames}

def main():
    root=Path(__file__).resolve().parents[1]
    clips=[simulate(1.1),simulate(1.4)]
    errors=[]
    for clip in clips:
        fine=simulate(clip['inertia'],DT/2)
        errors.append({'name':clip['name'],'contactTimeDifference':abs(fine['contactTime']-clip['contactTime']),
                       'contactAngleDifference':abs(fine['frames'][-1][3]-clip['frames'][-1][3])})
    payload={'source':'https://doi.org/10.1017/S0022112005005847','section':'5.2',
             'coefficients':{'CT':CT,'CR':CR,'A':A,'B':B,'mu1':MU1,'mu2':MU2},
             'displayScale':{'width':HALF*2,'releaseHeight':HEIGHT,'gravity':G},
             'initialConditions':{'theta':.2,'u':0,'v':0,'omega':0},
             'columns':['time','x','z','theta','vx','vz','omega'],
             'scope':'Planar rigid thin-card airborne ODE; stop at first table contact. No contact dynamics. Initial conditions are chosen for this comparison, not copied from Figure 3.',
             'clips':clips}
    out=root/'public/assets/photos-reference';out.mkdir(parents=True,exist_ok=True)
    (out/'apw-reference.json').write_text(json.dumps(payload,separators=(',',':')),encoding='utf-8')
    report=root/'test-results/photos-study/reference-baseline';report.mkdir(parents=True,exist_ok=True)
    (report/'convergence.json').write_text(json.dumps(errors,indent=2),encoding='utf-8')
    print(json.dumps({'clips':[{'name':c['name'],'contactTime':c['contactTime'],'frames':len(c['frames']),'angleRange':[min(f[3] for f in c['frames']),max(f[3] for f in c['frames'])]} for c in clips],'convergence':errors},indent=2))

if __name__=='__main__':main()
