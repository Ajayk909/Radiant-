sub init()
    k = Ink()
    t = m.top.findNode("title")
    t.font = Font("ExtraBold", 72)
    t.color = k.ink
    m.lead = m.top.findNode("lead")
    m.lead.font = Font("Medium", 34)
    m.lead.color = k.ink2
    m.lead.text = "On your phone, open Radiant and go to TV. Type this code:"
    m.status = m.top.findNode("status")
    m.status.font = Font("Medium", 28)
    m.status.color = k.ink3
    steps = m.top.findNode("steps")
    for each s in ["Guests: TV is in the menu at the bottom.", "Owner: Settings, then TV app."]
        l = NewLabel("Regular", 28, k.ink3)
        l.text = s
        steps.appendChild(l)
    end for
    f = m.top.findNode("foot")
    f.font = Font("Regular", 24)
    f.color = k.ink3
    f.text = "Connects to " + m.global.server
    m.codeRow = m.top.findNode("codeRow")
    m.poll = m.top.findNode("poll")
    m.poll.observeField("fire", "doPoll")
    m.renew = m.top.findNode("renew")
    m.renew.observeField("fire", "start")
    m.retry = m.top.findNode("retry")
    m.retry.observeField("fire", "start")
    showCode("······")
    start()
end sub

sub start()
    m.poll.control = "stop"
    m.status.text = "Getting a code…"
    Api("POST", "/tv/start", {}, "onStart")
end sub

sub onStart(ev as object)
    r = TakeTask(ev)
    if not Ok(r) or r.data.code = invalid then
        m.status.text = r.error + " Trying again…"
        m.retry.control = "start"
        return
    end if
    m.code = r.data.code
    m.key = r.data.key
    showCode(m.code)
    m.status.text = "Waiting for you to type it…"
    m.poll.control = "start"
    m.renew.control = "stop"
    m.renew.control = "start"
end sub

sub doPoll()
    Api("GET", "/tv/poll?code=" + UrlEsc(m.code) + "&key=" + UrlEsc(m.key), invalid, "onPoll")
end sub

sub onPoll(ev as object)
    r = TakeTask(ev)
    if not Ok(r) then return
    if r.data.token <> invalid then
        m.poll.control = "stop"
        m.renew.control = "stop"
        m.status.text = "Signed in as " + AnyStr(r.data.name) + "."
        m.top.getScene().callFunc("signedIn", { token: r.data.token })
    else if IsTrue(r.data.gone) then
        start()
    end if
end sub

' Six big letters, each on its own glass tile
sub showCode(code as string)
    while m.codeRow.getChildCount() > 0
        m.codeRow.removeChildIndex(0)
    end while
    n = Len(code)
    w = 132
    gap = 22
    x = (1920 - (n * w + (n - 1) * gap)) / 2
    for i = 1 to n
        g = m.codeRow.createChild("Group")
        g.translation = [x + (i - 1) * (w + gap), 0]
        bg = g.createChild("Poster")
        bg.uri = "pkg:/images/glass.9.png"
        bg.width = w
        bg.height = 168
        l = g.createChild("Label")
        l.font = Font("ExtraBold", 104)
        l.color = Ink().ink
        l.width = w
        l.height = 168
        l.horizAlign = "center"
        l.vertAlign = "center"
        l.text = Mid(code, i, 1)
        ' the tiles drop in one by one
        Rise(g, [x + (i - 1) * (w + gap), 0], 34, 0.06 * i)
    end for
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "OK" then
        start()
        return true
    end if
    return false
end function
