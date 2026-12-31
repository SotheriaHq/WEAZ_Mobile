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
def pixels(path,video=False):
    args=["ffmpeg","-hide_banner","-loglevel","error","-i",str(path)]
    args+=["-vf",("fps=15," if video else "")+"scale=360:640","-f","rawvideo","-pix_fmt","rgb24","-"]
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
def attribution(clip,frame):
    image=root/"attribution.png"
    cmd("ffmpeg","-hide_banner","-loglevel","error","-y","-ss",str(frame/15),"-i",str(clip),"-vf","crop=iw:ih/3:0:2*ih/3,scale=iw*2:ih*2","-frames:v","1",str(image))
    ocr=cmd("tesseract",str(image),"stdout","--psm","6").decode(errors="replace").lower()
    return all(x in ocr for x in ("powered","soteria","genesis"))
def trace_proof(clip,reduced=False):
    vals=[sample(f)[1] for f in pixels(clip)]
    maxv=max(vals)
    assert maxv>90,"No visible purple wordmark ink"
    candidates=[i for i,v in enumerate(vals) if 0.08*maxv<=v<=.8*maxv]
    branded=[]
    # Actual rendered partial frames must carry readable attribution. Bound OCR.
    for i in candidates[:30]:
        if attribution(clip,i): branded.append((i,vals[i]))
    full=[i for i,v in enumerate(vals) if v>=.8*maxv]
    if reduced:
        assert not branded,"Reduced-motion rendered partial trace"
        assert any(attribution(clip,i) for i in full[:12]),"Reduced-motion branding attribution missing"
        return
    assert len(branded)>=2 and max(v for _,v in branded)-min(v for _,v in branded)>=maxv*.12,"Distinct visible trace silhouettes and attribution not proven"
    # At least one later complete frame, not a static full raster throughout.
    assert any(i>branded[0][0] for i in full),"Trace completion not visibly captured"
    print(f"Trace: {len(branded)} branded intermediate frames; ink range {min(v for _,v in branded)}–{max(v for _,v in branded)} / {maxv}",flush=True)
def set_anim(value):
    for k in ("animator_duration_scale","transition_animation_scale","window_animation_scale"):
        a("shell","settings","put","global",k,value)
set_anim("1");stop()
cold=record("cold",45,launch)
trace_proof(cold)
initial=stable(limit=65);p0=pid();assert p0
print(f"Cold settled synthetic color {initial}, PID {p0}",flush=True)
def swipe(): a("shell","input","swipe","360","960","360","280","450")
sw=record("scroll",6,swipe)
next_color=stable();assert next_color!=initial,"Swipe did not change design"
seq=[sample(f)[0] for f in pixels(sw)]
nonnull=[x for x in seq if x is not None]
assert initial in nonnull and next_color in nonnull,"Both visual anchors not captured during scrolling"
first=nonnull.index(next_color)
assert initial not in nonnull[first+4:],"Scroll showed visible reversal/flicker to prior item"
# Center transitions may temporarily show two cards. Bound the rate of unclassified
# frames; this is an explicit visual proxy, not a device frame-rate guarantee.
assert seq.count(None)<=len(seq)//3,"Scroll has sustained visually blank/unclassified frames"
print(f"Scroll visual transition {initial}->{next_color}, {len(seq)} sampled frames, {seq.count(None)} non-dominant",flush=True)
a("shell","input","keyevent","KEYCODE_HOME")
time.sleep(1)
warm=record("warm",8,lambda:a("shell","monkey","-p",pkg,"1"))
assert pid()==p0,"Warm return unexpectedly changed PID"
assert stable(next_color)==next_color,"Warm background return changed anchor"
assert not any(attribution(warm,i) for i in range(0,len(pixels(warm)),15)),"Warm return replayed cold attribution"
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
tap_tab("Runway")
assert pid()==p0 and stable(next_color)==next_color,"Warm tab handoff changed process or anchor"
print("Actual Market/Runway tab round-trip restored visual anchor",flush=True)
log=root/"fixture.log";offset=log.stat().st_size
stop()
rel=record("restart",45,launch)
trace_proof(rel)
p1=pid();assert p1 and p1!=p0,"Process restart PID did not change"
assert stable(next_color)==next_color,"Restart did not return exact visual anchor"
expected=f"RESTORED 00000000-0000-4000-8000-{10+next_color:012d}"
assert expected in log.read_text()[offset:],"New process did not query exact restored synthetic anchor"
print(f"Process-death restart: PID {p0}->{p1}, exact guest synthetic transport receipt and matching visual anchor",flush=True)
set_anim("0");stop()
reduced=record("reduced-motion",45,launch)
trace_proof(reduced,reduced=True)
print("Reduced-motion static branding/attribution verified; no repeated partial trace",flush=True)
set_anim("1")
print("PASS synthetic local emulator visual proof. Does not attest physical device, production, or B423 actual HTTP; backend proof remains separate.",flush=True)
