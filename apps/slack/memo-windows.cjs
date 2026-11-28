const {randomUUID}=require("node:crypto")
const BASE="https://intranet.timeofpassion.com"
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function validMemoSender(event) {
  if(!event.senderFrame||event.senderFrame!==event.sender.mainFrame)return false
  try {
    const url=new URL(event.senderFrame.url)
    return url.origin===BASE&&(url.pathname==="/memos"||/^\/memo-window\/(new|[0-9a-f-]{36})$/i.test(url.pathname))
  }catch{return false}
}
function visibleBounds(bounds,displays) {
  const area=displays.find(d=>bounds&&bounds.x<d.x+d.width&&bounds.x+80>d.x&&bounds.y<d.y+d.height&&bounds.y+40>d.y)||displays[0]||{x:0,y:0,width:1440,height:900}
  const width=Math.min(area.width,Math.max(360,Number(bounds?.width)||420))
  const height=Math.min(area.height,Math.max(300,Number(bounds?.height)||520))
  const x=Number.isFinite(bounds?.x)?bounds.x:area.x+40
  const y=Number.isFinite(bounds?.y)?bounds.y:area.y+60
  return {width,height,x:Math.max(area.x,Math.min(area.x+area.width-width,x)),
    y:Math.max(area.y,Math.min(area.y+area.height-height,y))}
}
function newMemoBounds(displays,occupied) {
  const first=visibleBounds(undefined,displays)
  const area=displays[0]
  if (!area) return first
  const gap=16
  const right=area.x+area.width-first.width
  const bottom=area.y+area.height-first.height
  for(let y=first.y;y<=bottom;y+=first.height+gap) {
    for(let x=first.x;x<=right;x+=first.width+gap) {
      const overlaps=occupied.some(other=>x<other.x+other.width+gap&&x+first.width+gap>other.x
        && y<other.y+other.height+gap&&y+first.height+gap>other.y)
      if(!overlaps) return {...first,x,y}
    }
  }
  const offset=(occupied.length%8)*24
  return {...first,x:Math.min(first.x+offset,right),y:Math.min(first.y+offset,bottom)}
}
function createMemoWindows({createWindow,displays,load,save}) {
  let owner=null,changing=false,quitting=false
  const windows=new Map(),users=new Map()
  try {
    for(const user of load()?.users??[]) {
      if(typeof user.owner!=="string"||!Array.isArray(user.notes))continue
      users.set(user.owner,user.notes.filter(n=>ID.test(n.id)).slice(0,100).map(n=>({id:n.id,open:!!n.open,pinned:!!n.pinned,bounds:n.bounds,pending:!!n.pending})))
    }
  }catch{}
  const persist=()=>{try{save({users:[...users].map(([owner,notes])=>({owner,notes}))})}catch{}}
  function open(value) {
    if(!owner||!(value==="new"||ID.test(value)))return false
    const id=value==="new"?randomUUID():value
    const existing=windows.get(id)
    if(existing&&!existing.isDestroyed()){if(existing.isMinimized())existing.restore();existing.show();existing.focus();return true}
    if(windows.size>=30)return false
    const notes=users.get(owner)||[]
    let record=notes.find(n=>n.id===id)
    if(!record){record={id,open:true,pinned:false,pending:value==="new"};notes.push(record);users.set(owner,notes)}
    record.open=true
    const screens=displays()
    record.bounds=record.bounds?visibleBounds(record.bounds,screens):newMemoBounds(screens,[...windows.values()].map(win=>win.getBounds()))
    const memoUrl=BASE+"/memo-window/"+id
    const win=createWindow(record.pending?BASE+"/memo-window/new?draft="+id:memoUrl,{bounds:record.bounds,pinned:record.pinned})
    windows.set(id,win)
    if(record.pending)win.webContents.on("did-navigate-in-page",(_event,url,isMainFrame)=>{
      // 웹에서 서버 저장을 확인한 뒤 같은 창의 주소를 메모 상세 주소로 바꾼다.
      if(!record.pending||!isMainFrame||url!==memoUrl)return
      record.pending=false
      persist()
    })
    const remember=()=>{if(win.isDestroyed())return;record.bounds=win.getBounds();record.pinned=win.isAlwaysOnTop();persist()}
    win.on("move",remember);win.on("resize",remember)
    win.on("closed",()=>{windows.delete(id);if(!changing&&!quitting){record.open=false;persist()}})
    persist();return true
  }
  return {
    open,
    setOwner(next){
      if(next===owner)return
      changing=true
      for(const win of [...windows.values()])if(!win.isDestroyed())win.destroy()
      windows.clear();changing=false;owner=next
      if(owner)for(const note of (users.get(owner)||[]).filter(n=>n.open).slice(0,30))open(note.id)
    },
    pin(win,value){
      if(![...windows.values()].includes(win)||typeof value!=="boolean")return false
      win.setAlwaysOnTop(value);win.emit("move");return win.isAlwaysOnTop()
    },
    isMemo:win=>[...windows.values()].includes(win),
    quitting(value=true){quitting=value;persist()},
  }
}
module.exports={createMemoWindows,validMemoSender,visibleBounds}
