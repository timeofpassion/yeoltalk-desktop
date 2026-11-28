const test=require("node:test"),assert=require("node:assert/strict")
const {EventEmitter}=require("node:events")
const {createMemoWindows,validMemoSender}=require("../memo-windows.cjs")
const id="12345678-1234-4234-8234-123456789012"
function fixture(saved={users:[]}) {
  const windows=[]
  const manager=createMemoWindows({
    createWindow(url,options){
      const win=new EventEmitter()
      Object.assign(win,{url,bounds:options.bounds,pinned:options.pinned,dead:false,
        webContents:new EventEmitter(),isDestroyed(){return this.dead},getBounds(){return this.bounds},
        setAlwaysOnTop(value){this.pinned=value},isAlwaysOnTop(){return this.pinned},
        isMinimized:()=>false,show(){this.shown=true},focus(){},
        destroy(){this.dead=true;this.emit("closed")}})
      windows.push(win);return win
    },
    displays:()=>[{x:0,y:0,width:1440,height:900}],
    load:()=>saved,save:value=>{saved=JSON.parse(JSON.stringify(value))},
  })
  return {manager,windows,saved:()=>saved}
}
test("같은 메모는 창 하나를 재사용하고 위치·고정을 복원한다",()=>{
  const f=fixture();f.manager.setOwner("alice")
  f.manager.open(id);f.manager.open(id)
  assert.equal(f.windows.length,1)
  const win=f.windows[0]
  win.bounds={x:120,y:80,width:430,height:540};win.emit("move")
  f.manager.pin(win,true)
  const restored=fixture(f.saved());restored.manager.setOwner("alice")
  assert.equal(restored.windows.length,1)
  assert.deepEqual(restored.windows[0].bounds,win.bounds);assert.equal(restored.windows[0].pinned,true)
})
test("다른 계정 전환 시 기존 창을 닫고 그 계정 메모만 복원한다",()=>{
  const f=fixture();f.manager.setOwner("alice");f.manager.open(id)
  f.manager.setOwner("bob")
  assert.equal(f.windows[0].dead,true);assert.equal(f.windows.length,1)
  f.manager.setOwner("alice");assert.equal(f.windows.length,2)
})
test("새 메모 창은 빈 자리에 열리고 재실행하면 각자 위치를 복원한다",()=>{
  const f=fixture()
  f.manager.setOwner("alice")
  f.manager.open(id)
  f.manager.open("new")
  f.manager.open("new")
  const bounds=f.windows.map(win=>win.bounds)
  assert.ok(bounds[1].x>=bounds[0].x+bounds[0].width)
  assert.ok(bounds[2].x>=bounds[1].x+bounds[1].width)
  const restored=fixture(f.saved())
  restored.manager.setOwner("alice")
  assert.deepEqual(restored.windows.map(win=>win.bounds),bounds)
})
test("닫기는 창 복원 목록에서만 빼고 메모 데이터 요청을 보내지 않는다",()=>{
  const f=fixture();f.manager.setOwner("alice");f.manager.open(id)
  f.windows[0].destroy()
  const restored=fixture(f.saved());restored.manager.setOwner("alice")
  assert.equal(restored.windows.length,0)
})
test("앱 재실행 시 생성 중인 메모를 같은 ID로 재시도하고 저장 후에는 상세를 연다",()=>{
  const f=fixture();f.manager.setOwner("alice");f.manager.open("new")
  const pendingUrl=f.windows[0].url
  const draftId=new URL(pendingUrl).searchParams.get("draft")
  assert.ok(draftId)
  const resumed=fixture(f.saved());resumed.manager.setOwner("alice")
  assert.equal(resumed.windows[0].url,pendingUrl)
  const savedUrl="https://intranet.timeofpassion.com/memo-window/"+draftId
  resumed.windows[0].webContents.emit("did-navigate-in-page",{},savedUrl,false)
  assert.equal(resumed.saved().users[0].notes[0].pending,true)
  resumed.windows[0].webContents.emit("did-navigate-in-page",{},savedUrl,true)
  const restored=fixture(resumed.saved());restored.manager.setOwner("alice")
  assert.equal(restored.windows[0].url,savedUrl)
})
test("분리된 모니터의 저장 좌표는 현재 화면 안으로 옮긴다",()=>{
  const f=fixture({users:[{owner:"alice",notes:[{id,open:true,pinned:false,bounds:{x:8000,y:-2000,width:420,height:520}}]}]})
  f.manager.setOwner("alice")
  assert.ok(f.windows[0].bounds.x>=0&&f.windows[0].bounds.x<1440)
  assert.ok(f.windows[0].bounds.y>=0&&f.windows[0].bounds.y<900)
})
test("외부·iframe·다른 내부 페이지는 메모 IPC를 호출할 수 없다",()=>{
  const main={}
  const event=url=>({sender:{mainFrame:main},senderFrame:Object.assign(main,{url})})
  assert.equal(validMemoSender(event("https://intranet.timeofpassion.com/memos")),true)
  assert.equal(validMemoSender(event("https://evil.example/memos")),false)
  assert.equal(validMemoSender(event("https://intranet.timeofpassion.com/slack")),false)
  assert.equal(validMemoSender({sender:{mainFrame:{}},senderFrame:{url:"https://intranet.timeofpassion.com/memos"}}),false)
})
