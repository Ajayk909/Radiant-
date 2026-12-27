sub init()
    t = m.top.findNode("title")
    t.font = Font("ExtraBold", 72)
    t.color = Ink().ink
    m.body = m.top.findNode("body")
    m.body.font = Font("Medium", 32)
    m.body.color = Ink().ink2
    m.btn = NewButton("Try again", "retry", "restart")
    m.btn.translation = [(1920 - m.btn.w) / 2, 0]
    m.top.findNode("btns").appendChild(m.btn)
    ButtonFocus(m.btn, true)
    m.again = m.top.findNode("again")
    m.again.observeField("fire", "retry")
    m.again.control = "start"
end sub

sub onData()
    m.body.text = "Radiant at " + m.global.server + " isn't answering. Check that the PC is on and Radiant is running. Trying again every 15 seconds."
end sub

sub retry()
    Api("GET", "/session", invalid, "onSession")
end sub

sub onSession(ev as object)
    r = TakeTask(ev)
    if r.status <> 0 then
        m.again.control = "stop"
        if Ok(r) and IsTrue(r.data.authed) then
            m.global.who = AnyStr(r.data.name)
            m.global.role = AnyStr(r.data.role)
            m.global.torbox = IsTrue(r.data.torbox)
            m.global.downloads = IsTrue(r.data.downloads)
            m.top.getScene().callFunc("reset", { screen: "HomeScreen", data: {} })
        else
            m.top.getScene().callFunc("signedOut", {})
        end if
    end if
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "OK" then
        retry()
        return true
    end if
    return false
end function
