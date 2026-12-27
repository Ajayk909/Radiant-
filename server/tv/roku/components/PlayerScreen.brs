sub init()
    k = Ink()
    m.video = m.top.findNode("video")
    m.video.setCertificatesFile("common:/certs/ca-bundle.crt")
    m.video.initClientCertificates()
    m.video.observeField("state", "onState")
    m.waitBox = m.top.findNode("wait")
    t = m.top.findNode("waitTitle")
    t.font = Font("ExtraBold", 56)
    t.color = k.ink
    m.waitTitle = t
    m.waitText = m.top.findNode("waitText")
    m.waitText.font = Font("Medium", 30)
    m.waitText.color = k.ink2
    m.top.findNode("upKicker").font = Font("Bold", 22)
    m.top.findNode("upKicker").color = k.acc
    m.upName = m.top.findNode("upName")
    m.upName.font = Font("SemiBold", 30)
    m.upName.color = k.ink
    m.tick = m.top.findNode("tick")
    m.tick.observeField("fire", "saveProgress")
    m.retry = m.top.findNode("retry")
    m.retry.observeField("fire", "askWatch")
    m.tries = 0
    m.top.observeField("focusedChild", "onFocusChange")
end sub

sub onFocusChange()
    if m.top.hasFocus() then m.video.setFocus(true)
end sub

sub onData()
    d = m.top.data
    m.d = d
    m.waitTitle.text = UCase(AnyStr(d.title))
    m.waitText.text = AnyStr(d.label)
    if d.url <> invalid then
        start(d.url, AnyStr(d.format), 0)
    else
        m.tries = 0
        if Num(d.resume) < 0 then
            Api("GET", "/progress?file=" + UrlEsc(d.file), invalid, "onPlace")
        else
            m.resume = Num(d.resume)
            askWatch()
        end if
    end if
end sub

sub onPlace(ev as object)
    r = TakeTask(ev)
    m.resume = 0
    if Ok(r) then m.resume = Num(r.data.at)
    askWatch()
end sub

' Library files play through Jellyfin as HLS, sized for the TV
sub askWatch()
    m.waitText.text = Join([m.d.label, "Starting…"], "  ·  ")
    Api("GET", "/watch?file=" + UrlEsc(m.d.file) + "&q=1080", invalid, "onWatch")
end sub

sub onWatch(ev as object)
    r = TakeTask(ev)
    if Ok(r) and r.data.hls <> invalid then
        start(m.global.server + r.data.hls, "hls", m.resume)
    else if Ok(r) and IsTrue(r.data.pending) and m.tries < 8 then
        m.tries = m.tries + 1
        m.waitText.text = "Almost ready. Radiant is adding this file to Jellyfin…"
        m.retry.control = "start"
    else
        e = r.error
        if e = "" then e = "This video can't play on the TV right now."
        m.waitText.text = e
        Say(e)
    end if
end sub

sub start(url as string, fmt as string, from as float)
    c = CreateObject("roSGNode", "ContentNode")
    c.url = url
    c.title = AnyStr(m.d.title)
    if AnyStr(m.d.label) <> "" and AnyStr(m.d.label) <> AnyStr(m.d.title) then c.secondaryTitle = AnyStr(m.d.label)
    if fmt <> "" then c.streamFormat = fmt
    if from > 30 then c.playStart = from
    m.video.content = c
    m.video.control = "play"
    m.video.setFocus(true)
end sub

sub onState()
    s = m.video.state
    if s = "playing" then
        m.waitBox.visible = false
        m.top.findNode("upNext").visible = false
        if m.d.file <> invalid then m.tick.control = "start"
    else if s = "finished" then
        saveProgress()
        m.tick.control = "stop"
        playNext()
    else if s = "error" then
        m.tick.control = "stop"
        m.waitBox.visible = true
        msg = "This video won't play on the TV."
        if m.video.errorMsg <> invalid and m.video.errorMsg <> "" then msg = msg + " (" + m.video.errorMsg + ")"
        m.waitText.text = msg
        Say(msg)
    end if
end sub

sub saveProgress()
    if m.d.file = invalid then return
    at = m.video.position
    dur = m.video.duration
    if at < 5 or dur <= 0 then return
    Api("POST", "/progress", { file: m.d.file, at: at, dur: dur, type: m.d.type, id: m.d.id, title: m.d.title, poster: m.d.poster, label: m.d.label }, "onSaved")
end sub

sub onSaved(ev as object)
    TakeTask(ev)
end sub

' A show's next episode starts by itself
sub playNext()
    q = m.d.queue
    if q = invalid or m.d.index = invalid then
        m.top.getScene().callFunc("back", {})
        return
    end if
    i = Int(Num(m.d.index)) + 1
    if i >= q.count() then
        m.top.getScene().callFunc("back", {})
        return
    end if
    f = q[i]
    nd = {}
    nd.append(m.d)
    nd.file = f.file
    nd.label = AnyStr(f.label)
    nd.index = i
    nd.resume = 0
    m.d = nd
    m.upName.text = AnyStr(f.label)
    m.top.findNode("upNext").visible = true
    m.waitBox.visible = true
    m.waitTitle.text = UCase(AnyStr(nd.title))
    m.resume = 0
    m.tries = 0
    askWatch()
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "back" then
        saveProgress()
        m.tick.control = "stop"
        m.retry.control = "stop"
        m.video.control = "stop"
        return false
    end if
    if press and key = "OK" then m.top.findNode("upNext").visible = false
    return false
end function
