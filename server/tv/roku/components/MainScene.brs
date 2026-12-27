sub init()
    m.top.backgroundColor = Ink().bg
    m.top.backgroundUri = ""
    m.stack = m.top.findNode("stack")
    m.screens = []
    m.toastBox = m.top.findNode("toastBox")
    m.toastText = m.top.findNode("toastText")
    m.toastText.font = Font("SemiBold", 28)
    m.toastText.color = Ink().ink
    m.toastTimer = m.top.findNode("toastTimer")
    m.toastTimer.observeField("fire", "hideToast")
    if m.global.token = "" then
        resetTo("PairScreen", {})
    else
        checkSession()
    end if
end sub

sub checkSession()
    Api("GET", "/session", invalid, "onSession")
end sub

sub onSession(ev as object)
    r = TakeTask(ev)
    if Ok(r) and IsTrue(r.data.authed) then
        m.global.who = AnyStr(r.data.name)
        m.global.role = AnyStr(r.data.role)
        m.global.torbox = IsTrue(r.data.torbox)
        m.global.downloads = IsTrue(r.data.downloads)
        resetTo("HomeScreen", {})
    else if r.status = 0 then
        resetTo("OfflineScreen", { error: r.error })
    else
        signedOut({})
    end if
end sub

' ---- The screen stack ----
function navigate(args as object) as boolean
    s = CreateObject("roSGNode", args.screen)
    if s = invalid then return false
    if m.screens.count() > 0 then m.screens.peek().visible = false
    m.stack.appendChild(s)
    m.screens.push(s)
    if args.data <> invalid then s.data = args.data
    s.setFocus(true)
    return true
end function

function back(args as object) as boolean
    if m.screens.count() < 2 then return false
    top = m.screens.pop()
    m.stack.removeChild(top)
    prev = m.screens.peek()
    prev.visible = true
    prev.setFocus(true)
    if prev.hasField("resumed") then prev.resumed = true
    return true
end function

function reset(args as object) as boolean
    data = args.data
    if data = invalid then data = {}
    resetTo(args.screen, data)
    return true
end function

sub resetTo(name as string, data as object)
    while m.screens.count() > 0
        m.stack.removeChild(m.screens.pop())
    end while
    navigate({ screen: name, data: data })
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "back" then return back({})
    return false
end function

' ---- Signing in and out ----
function signedIn(args as object) as boolean
    reg = CreateObject("roRegistrySection", "radiant")
    reg.Write("token", args.token)
    reg.Write("server", m.global.server)
    reg.Flush()
    m.global.token = args.token
    checkSession()
    return true
end function

function signedOut(args as object) as boolean
    reg = CreateObject("roRegistrySection", "radiant")
    reg.Delete("token")
    reg.Flush()
    m.global.token = ""
    if m.screens.count() = 1 and m.screens[0].subtype() = "PairScreen" then return true
    resetTo("PairScreen", {})
    return true
end function

' ---- Short messages at the bottom ----
function toast(args as object) as boolean
    m.toastText.text = AnyStr(args.text)
    w = m.toastText.localBoundingRect().width
    m.toastText.width = 0
    w = m.toastText.localBoundingRect().width + 96
    if w > 1500 then w = 1500
    m.toastText.width = w
    m.top.findNode("toastBg").width = w
    m.toastBox.translation = [(1920 - w) / 2, 950]
    m.toastBox.visible = true
    m.top.findNode("toastIn").control = "start"
    m.toastTimer.control = "stop"
    m.toastTimer.control = "start"
    return true
end function

sub hideToast()
    m.toastBox.visible = false
    m.toastBox.opacity = 0
end sub
