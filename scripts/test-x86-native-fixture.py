"""Loopback-only synthetic visual fixture; no production/credential/provider transport."""
import http.server, json, struct, zlib, urllib.parse, sys
COLORS=[(35,150,211),(226,92,37),(35,155,71),(157,96,207)]
def uuid(n): return f"00000000-0000-4000-8000-{n:012d}"
def chunk(k,d): return struct.pack(">I",len(d))+k+d+struct.pack(">I",zlib.crc32(k+d)&0xffffffff)
def png(rgb):
    w,h=480,720
    raw=(b'\0'+bytes(rgb)*w)*h
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
ROWS=[]
for i,color in enumerate(COLORS):
    media={"id":uuid(100+i),"fileId":uuid(200+i),"type":"IMAGE","status":"READY","displayUrl":f"http://10.0.2.2:3040/media/{i}.png","width":480,"height":720}
    ROWS.append({"id":uuid(20+i),"collectionId":uuid(10+i),"entityType":"DESIGN","sourceType":"DESIGN","title":f"QA Anchor {i+1}","description":"Synthetic local emulator fixture","brand":{"id":uuid(2),"name":"QA Fixture","username":"qa_fixture"},"primaryMedia":media,"mediaItems":[media],"stats":{},"viewerState":{},"createdAt":f"2026-01-0{4-i}T00:00:00.000Z","acceptsOrders":False})
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,code,obj,fmt="application/json"):
        data=json.dumps(obj).encode() if fmt=="application/json" else obj
        self.send_response(code); self.send_header("Content-Type",fmt); self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
    def do_GET(self):
        parsed=urllib.parse.urlsplit(self.path); path=parsed.path
        if path=="/health": return self.reply(200,{"ok":True})
        if path.startswith("/media/") and path.endswith(".png"):
            name=path[len("/media/"):-4]
            if name in ["0","1","2","3"]: return self.reply(200,png(COLORS[int(name)]),"image/png")
        if path.rstrip("/").endswith("/collections/market"):
            p=urllib.parse.parse_qs(parsed.query); anchor=p.get("resumeAnchorId",[None])[0]
            if anchor is not None:
                if self.headers.get("x-runway-resume-proof")!="guest" or p.get("resumeViewer")!=["guest"]:
                    return self.reply(400,{"error":"Unexpected fixture principal"})
                i=next((i for i,row in enumerate(ROWS) if row["collectionId"]==anchor),None)
                if i is None: return self.reply(400,{"error":"Unexpected fixture anchor"})
                print(f"RESTORED {anchor}",flush=True)
                return self.reply(200,{"items":ROWS[i:]+ROWS[:i],"hasNextPage":False,"nextCursor":None,"resumeStatus":"RESTORED"})
            print("FIRST_PAGE",flush=True)
            return self.reply(200,{"items":ROWS,"hasNextPage":False,"nextCursor":None})
        return self.reply(404,{"error":"Unimplemented synthetic read"})
    def do_POST(self): self.reply(405,{"error":"Fixture has no business writes"})
    do_PUT=do_PATCH=do_DELETE=do_POST
http.server.ThreadingHTTPServer(("127.0.0.1",3040),Handler).serve_forever()
