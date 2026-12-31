"""Fail-closed actual x86 emulator proof. No mock UI, external network or credentials."""
import subprocess as sp, sys, time, pathlib, hashlib, re, xml.etree.ElementTree as ET
root=pathlib.Path(sys.argv[1]); adb=["adb","-s","emulator-5554"]
pkg="com.wiez.wiez.emulatorqa"
uri="arumobile://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081"
colors=[(35,150,211),(226,92,37),(35,155,71),(157,96,207)]
def cmd(*a,timeout=30): return sp.check_output(a,timeout=timeout)
def a(*args,timeout=30): return cmd(*adb,*args,timeout=timeout)
def pid(): return sp.run([*adb,"shell","pidof",pkg],capture_output=True,text=True,timeout=10).stdout.strip()
def stop():
    a("shell","am","force-stop",pkg)
    for _ in range(20):
        if not pid(): return
        time.sleep(.2)
    raise AssertionError("force-stop did not remove process")
def launch():
    a("shell","am","start","-W","-a","android.intent.action.VIEW","-d",uri,pkg,timeout=40)
def pixels(path,video=False,fps=15):
    args=["ffmpeg","-hide_banner","-loglevel","error","-i",str(path)]
    args+=["-vf",(f"fps={fps}," if video else "")+"scale=360:640","-f","rawvideo","-pix_fmt","rgb24","-"]
    raw=cmd(*args,timeout=75); n=360*640*3
    assert len(raw)>=n and len(raw)%n==0,"no complete visual frames"
    return [raw[i:i+n] for i in range(0,len(raw),n)]
def sample(frame):
    # Center of the content; retain physical pixels, not accessibility state.
    counts=[0]*4; purple=0
    for y in range(180,460,3):
        for x in range(70,290,3):
            i=(y*360+x)*3;r,g,b=frame[i:i+3]
            if r>55 and b>80 and r>g+25 and b>g+35 and b>r: purple+=1
            for n,(cr,cg,cb) in enumerate(colors):
                if abs(r-cr)+abs(g-cg)+abs(b-cb)<45: counts[n]+=1
    idx=max(range(4),key=counts.__getitem__)
    return (idx if counts[idx]>1000 else None),purple
def shot():
    p=root/"current.png";p.write_bytes(a("exec-out","screencap","-p"))
    return sample(pixels(p)[0])[0]
def stable(expected=None,limit=50):
    end=time.monotonic()+limit;last=None;count=0
    while time.monotonic()<end:
        i=shot()
        if i is not None and i==last: count+=1
        else: count=1;last=i
        if i is not None and count>=3 and (expected is None or i==expected):return i
        time.sleep(.3)
    raise AssertionError(f"stable synthetic visual anchor not reached, expected={expected}, last={last}")
def record(name,seconds,operation):
    dst="/sdcard/qa-"+name+".mp4";local=root/(name+".mp4")
    p=sp.Popen([*adb,"shell","screenrecord","--time-limit",str(seconds),"--bit-rate","4000000",dst],stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    try:
        time.sleep(.6);measurement_start=time.monotonic();operation()
        elapsed=time.monotonic()-measurement_start
        p.wait(timeout=seconds+15);assert p.returncode==0,"screen recording failed"
        a("pull",dst,str(local));a("shell","rm",dst)
        print(f"{name}: callback elapsed {elapsed:.2f}s, actual capture SHA256 {hashlib.sha256(local.read_bytes()).hexdigest()}",flush=True)
        return local
    finally:
        if p.poll() is None:p.terminate()
def attribution(clip,frame,fps=15):
    image=root/"attribution.png"
    cmd("ffmpeg","-hide_banner","-loglevel","error","-y","-ss",str(frame/fps),"-i",str(clip),"-vf","crop=iw:ih/3:0:2*ih/3,scale=iw*2:ih*2","-frames:v","1",str(image))
    ocr=cmd("tesseract",str(image),"stdout","--psm","6").decode(errors="replace").lower()
    return all(x in ocr for x in ("powered","soteria","genesis"))
def startup_probe(frame):
    # Pair a central, bounded wordmark ROI with the separate bottom attribution
    # ROI. Reject product-media frames before any purple-ink comparison.
    white=total=ink=green=gold=0
    for y in range(120,500,4):
        for x in range(25,335,4):
            i=(y*360+x)*3;r,g,b=frame[i:i+3];total+=1
            if min(r,g,b)>=238:white+=1
            if 245<=y<=390 and 48<=x<=312 and r>50 and b>80 and r>g+25 and b>g+35 and b>r:ink+=1
    for y in range(490,630,2):
        for x in range(90,270,2):
            i=(y*360+x)*3;r,g,b=frame[i:i+3]
            if abs(r-16)+abs(g-69)+abs(b-55)<55:green+=1
            if abs(r-118)+abs(g-96)+abs(b-68)<55:gold+=1
    return (ink if white>=.72*total and green>=5 and gold>=5 and sample(frame)[0] is None else None)
def startup_groups(clip):
    probes=[startup_probe(f) for f in pixels(clip,True)]
    groups=[]; current=[]
    for i,v in enumerate(probes):
        if v is not None:
            if current and i-current[-1][0]>2:groups.append(current);current=[]
            current.append((i,v))
        elif current and i-current[-1][0]>2:
            groups.append(current);current=[]
    if current:groups.append(current)
    return groups
def trace_proof(clip,reduced=False):
    groups=startup_groups(clip)
    assert groups,"No white startup segment paired with attribution color signature"
    for group in groups:
        maximum=max(v for _,v in group)
        if maximum<50:continue
        # All candidates derive from one contiguous branded startup segment.
        # Require OCR of the actual partial/full frames in chronological order.
        full=[(i,v) for i,v in group if v>=.82*maximum]
        if reduced:
            partial=[i for i,v in group if .08*maximum<=v<.82*maximum]
            if any(attribution(clip,i) for i in partial):raise AssertionError("Reduced-motion rendered partial trace")
            if any(attribution(clip,i) for i,_ in full[:12]):return
            continue
        low=[(i,v) for i,v in group if .08*maximum<=v<.45*maximum]
        mid=[(i,v) for i,v in group if .45*maximum<=v<.82*maximum]
        # Use earliest/last diverse count frames; no unordered later-product maxima.
        for li,lv in low[:18]:
            if not attribution(clip,li):continue
            for mi,mv in [(i,v) for i,v in mid if i>li and v>=lv+.12*maximum][:18]:
                if not attribution(clip,mi):continue
                for fi,fv in [(i,v) for i,v in full if i>mi and v>=mv+.08*maximum][:12]:
                    if attribution(clip,fi):
                        print(f"Ordered branded startup trace frames {li}<{mi}<{fi}, ROI ink {lv}<{mv}<{fv}",flush=True)
                        return
    raise AssertionError("Reduced-motion full static attribution not proved" if reduced else "Ordered attribution-paired partial→mid→full startup ink not proved")
def first_visual_content(clip,expected=None):
    sequence=[sample(f)[0] for f in pixels(clip,True,fps=15)]
    for i in range(2,len(sequence)):
        if sequence[i] is not None and sequence[i-2:i+1]==[sequence[i]]*3:
            assert expected is None or sequence[i]==expected, f"First stable visual anchor {sequence[i]} did not match expected {expected}"
            # Relative to capture start (began 0.6 sec before issuing navigation),
            # not physical cold-start performance.
            print(f"First stable synthetic visual frame {i/15:.3f}s after capture start (15fps)",flush=True)
            return sequence[i]
    raise AssertionError("First stable visual content not captured")
def no_warm_intro(clip):
    # Every sampled visually plausible startup frame is checked, not just 1/s.
    for group in startup_groups(clip):
        if any(attribution(clip,i) for i,_ in group):raise AssertionError("Warm return replayed branded cold introduction")
def motion_position(frame,target):
    rows=[];classified=0
    for y in range(140,510,4):
        hits=[0]*4
        for x in range(110,250,4):
            i=(y*360+x)*3;r,g,b=frame[i:i+3]
            for n,(cr,cg,cb) in enumerate(colors):
                if abs(r-cr)+abs(g-cg)+abs(b-cb)<45:hits[n]+=1
        idx=max(range(4),key=hits.__getitem__)
        if hits[idx]>=22:
            classified+=1
            if idx==target:rows.append(y)
    # Actual top edge of the entering fixture, in sampled screen coordinates;
    # no target yet means its boundary is below the ROI.
    return (min(rows) if rows else 510, classified, len(rows))
def scroll_proof(clip,initial,target):
    frames=pixels(clip,True,fps=30)
    states=[sample(f)[0] for f in frames]
    assert initial in states and target in states,"Both visual anchors not captured"
    assert states[0]==initial and states[-1]==target,"Missing stable scroll endpoints"
    obs=[motion_position(f,target) for f in frames]
    partial=[edge for edge,n,k in obs if n>=35 and 0<k<70 and 140<edge<510]
    assert len(set(partial))>=3,"Moving card boundary not evidenced at three intermediate positions"
    run=longest=0
    for _,n,_ in obs:
        run=run+1 if n<35 else 0;longest=max(longest,run)
    assert longest<=2,f"Consecutive blank/unclassified frames: {longest}"
    first=next(i for i,(e,n,k) in enumerate(obs) if n>=35 and k>0)
    final=next(i for i,(e,n,k) in enumerate(obs[first:],first) if n>=70 and k>=70)
    path=[e for e,n,k in obs[first:final+1] if n>=35]
    assert all(b<=a+16 for a,b in zip(path,path[1:])),"Actual entering-card boundary reversed/shook during scroll"
    settled=[e for e,n,k in obs[final:] if n>=70 and k>=70]
    assert len(settled)>=5 and max(settled)-min(settled)<=12,"Settled visual card position not stable"
    assert all(n>=70 and k>=70 for _,n,k in obs[final+4:]),"Settled anchor receded/flickered"
    print(f"Scroll actual boundary path with {len(set(partial))} intermediate positions, max consecutive blank frames {longest}, settled edge span {max(settled)-min(settled)} px; 30-fps synthetic visual sample, not physical device benchmark",flush=True)
def set_anim(value):
    for k in ("animator_duration_scale","transition_animation_scale","window_animation_scale"):
        a("shell","settings","put","global",k,value)
set_anim("1");stop()
cold=record("cold",45,launch)
trace_proof(cold)
initial=first_visual_content(cold);assert stable(initial,limit=65)==initial;p0=pid();assert p0
print(f"Cold settled synthetic color {initial}, PID {p0}",flush=True)
def swipe(): a("shell","input","swipe","360","960","360","280","450")
sw=record("scroll",6,swipe)
next_color=stable();assert next_color!=initial,"Swipe did not change design"
scroll_proof(sw,initial,next_color)
a("shell","input","keyevent","KEYCODE_HOME")
time.sleep(1)
warm=record("warm",8,lambda:a("shell","monkey","-p",pkg,"1"))
assert pid()==p0,"Warm return unexpectedly changed PID"
assert stable(next_color)==next_color,"Warm background return changed anchor"
no_warm_intro(warm);first_visual_content(warm,next_color)
print("Warm background same PID and visual anchor, no cold replay",flush=True)
def tap_tab(name):
    a("shell","uiautomator","dump","/sdcard/qa-window.xml")
    tree=ET.fromstring(a("shell","cat","/sdcard/qa-window.xml"))
    nodes=[x for x in tree.iter("node") if any(x.get(k,"").strip().lower()==name.lower() for k in ("text","content-desc"))]
    bounds={x.get("bounds","") for x in nodes if x.get("enabled")=="true"}
    assert len(bounds)==1,f"Unique visible tab not proved: {name}"
    v=list(map(int,re.findall(r"\d+",next(iter(bounds)))))
    assert len(v)==4 and 0<=v[0]<v[2]<=720 and 0<=v[1]<v[3]<=1280
    a("shell","input","tap",str((v[0]+v[2])//2),str((v[1]+v[3])//2))
tap_tab("Market");time.sleep(2)
assert shot() is None,"Market navigation did not leave synthetic Runway visual"
tabwarm=record("tab-warm",8,lambda:tap_tab("Runway"))
no_warm_intro(tabwarm);first_visual_content(tabwarm,next_color)
assert pid()==p0 and stable(next_color)==next_color,"Warm tab handoff changed process or anchor"
print("Actual Market/Runway tab round-trip restored visual anchor",flush=True)
log=root/"fixture.log";offset=log.stat().st_size
stop()
rel=record("restart",45,launch)
trace_proof(rel)
p1=pid();assert p1 and p1!=p0,"Process restart PID did not change"
assert first_visual_content(rel,next_color)==next_color and stable(next_color)==next_color,"Restart did not return exact visual anchor"
expected=f"RESTORED 00000000-0000-4000-8000-{10+next_color:012d}"
assert expected in log.read_text()[offset:],"New process did not query exact restored synthetic anchor"
print(f"Process-death restart: PID {p0}->{p1}, exact guest synthetic transport receipt and matching visual anchor",flush=True)
set_anim("0");stop()
reduced=record("reduced-motion",45,launch)
trace_proof(reduced,reduced=True)
print("Reduced-motion static branding/attribution verified; no repeated partial trace",flush=True)
set_anim("1")
print("PASS synthetic local emulator visual proof. Does not attest physical device, production, or B423 actual HTTP; backend proof remains separate.",flush=True)
