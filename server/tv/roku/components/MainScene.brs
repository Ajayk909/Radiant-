sub init()
    m.top.backgroundColor = Ink().bg
    m.top.backgroundUri = ""
    m.stack = m.top.findNode("stack")
    m.screens = []
    m.leaving = invalid
    m.settle = m.top.findNode("settle")
    m.settle.observeField("fire", "onSettled")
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
' The new screen rises into place while the old one fades. (The player just appears: video can't be faded.)
function navigate(args as object) as boolean
    s = CreateObject("roSGNode", args.screen)
    if s = invalid then return false
    finishLeaving()
    s.id = NewId()
    prev = invalid
    if m.screens.count() > 0 then prev = m.screens.peek()
    video = (args.screen = "PlayerScreen")
    if not video then s.opacity = 0
    m.stack.appendChild(s)
    m.screens.push(s)
    if args.data <> invalid then s.data = args.data
    if video then
        if prev <> invalid then prev.visible = false
    else
        if prev <> invalid then Glide(prev, "opacity", 0.0, 0.2)
        s.translation = [0, 44]
        Glide(s, "opacity", 1.0, 0.38, 0.08)
        Glide(s, "translation", [0.0, 0.0], 0.5, 0.08, "outQuart")
        m.settle.control = "stop"
        m.settle.control = "start"
    end if
    s.setFocus(true)
    return true
end function

function back(args as object) as boolean
    if m.screens.count() < 2 then return false
    finishLeaving()
    top = m.screens.pop()
    prev = m.screens.peek()
    prev.visible = true
    if top.subtype() = "PlayerScreen" then
        m.stack.removeChild(top)
        prev.opacity = 1
    else
        m.leaving = top
        Glide(top, "opacity", 0.0, 0.2)
        Glide(top, "translation", [0.0, 44.0], 0.26, 0.0, "inCubic")
        Glide(prev, "opacity", 1.0, 0.34, 0.08)
        m.settle.control = "stop"
        m.settle.control = "start"
    end if
    prev.setFocus(true)
    if prev.hasField("resumed") then prev.resumed = true
    return true
end function

' Once the movement is over, screens behind stop being drawn and the one that left is thrown away
sub onSettled()
    finishLeaving()
    for i = 0 to m.screens.count() - 2
        m.screens[i].visible = false
    end for
end sub

sub finishLeaving()
    if m.leaving <> invalid then
        m.stack.removeChild(m.leaving)
        m.leaving = invalid
    end if
end sub

function reset(args as object) as boolean
    data = args.data
    if data = invalid then data = {}
    resetTo(args.screen, data)
    return true
end function

sub resetTo(name as string, data as object)
    finishLeaving()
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
    m.toastText.width = 0
    m.toastText.text = AnyStr(args.text)
    w = m.toastText.localBoundingRect().width + 96
    if w > 1500 then w = 1500
    m.toastText.width = w
    m.top.findNode("toastBg").width = w
    m.toastBox.visible = true
    Rise(m.toastBox, [(1920 - w) / 2, 950], 30, 0.0, 0.3)
    m.toastTimer.control = "stop"
    m.toastTimer.control = "start"
    return true
end function

sub hideToast()
    m.toastBox.visible = false
    m.toastBox.opacity = 0
end sub
