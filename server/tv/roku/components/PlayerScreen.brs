sub init()
    k = Ink()
    m.video = m.top.findNode("video")
    m.video.setCertificatesFile("common:/certs/ca-bundle.crt")
    m.video.initClientCertificates()
    m.video.observeField("state", "onState")
    m.video.observeField("position", "onPosition")
    m.video.observeField("availableAudioTracks", "onTracks")
    m.video.observeField("availableSubtitleTracks", "onTracks")
    m.hold = m.top.findNode("hold")
    m.waitBox = m.top.findNode("wait")
    m.waitTitle = styled("waitTitle", "ExtraBold", 56, k.ink)
    m.waitText = styled("waitText", "Medium", 30, k.ink2)
    m.buffering = m.top.findNode("buffering")
    styled("bufText", "SemiBold", 30, k.ink)
    m.hint = m.top.findNode("hint")
    m.hintText = styled("hintText", "SemiBold", 28, k.ink)
    m.top.findNode("hintTimer").observeField("fire", "hideHint")
    m.pillBox = m.top.findNode("pill")
    m.drop = m.top.findNode("drop")
    m.drop.observeField("picked", "onMenuPick")
    m.drop.observeField("closed", "closeMenu")
    m.flash = m.top.findNode("flash")
    m.flashIcon = m.top.findNode("flashIcon")
    m.flashText = styled("flashText", "ExtraBold", 40, k.ink)
    m.top.findNode("flashTimer").observeField("fire", "hideFlash")

    ' The controls
    m.osd = m.top.findNode("osd")
    m.dock = m.top.findNode("dock")
    m.gone = m.top.findNode("gone")
    m.gone.observeField("fire", "afterHide")
    m.osdTitle = styled("osdTitle", "ExtraBold", 56, k.ink)
    m.osdSub = styled("osdSub", "Medium", 30, k.ink2)
    m.clock = styled("clock", "SemiBold", 30, k.ink2)
    m.fill = m.top.findNode("fill")
    m.knob = m.top.findNode("knob")
    m.scrubBox = m.top.findNode("scrubBox")
    m.scrubLbl = styled("scrub", "Bold", 30, k.ink)
    m.tNow = styled("tNow", "SemiBold", 28, k.ink)
    m.tLeft = styled("tLeft", "SemiBold", 28, k.ink2)
    buildControls()

    m.shown = false
    m.menuOpen = false
    m.zone = "btns"
    m.cur = "pp"
    m.idle = m.top.findNode("idle")
    m.idle.observeField("fire", "onIdle")
    m.seekWait = m.top.findNode("seekWait")
    m.seekWait.observeField("fire", "doSeek")
    m.scrubbing = false

    m.tick = m.top.findNode("tick")
    m.tick.observeField("fire", "saveProgress")
    m.retry = m.top.findNode("retry")
    m.retry.observeField("fire", "askWatch")
    m.tries = 0
    m.skip = invalid
    m.pillKind = ""
    m.dismissed = {}
    m.autoSubsDone = false
    m.hinted = false
    m.hls = invalid
    m.mode = ""
    m.top.observeField("focusedChild", "onFocusChange")
end sub

function styled(id as string, weight as string, size as integer, color as string) as object
    l = m.top.findNode(id)
    l.font = Font(weight, size)
    l.color = color
    return l
end function

' Every control once; they're shown, hidden and moved as needed
sub buildControls()
    holder = m.top.findNode("btns")
    caps = m.top.findNode("caps")
    ' left to right, as Left/Right walk them
    m.order = ["over", "nxt", "bk", "pp", "fw", "aud", "cc", "qual"]
    spec = {
        over: ["restart", 84, "Start over"], nxt: ["next", 84, "Next episode"],
        bk: ["back10", 104, "Back 10s"], pp: ["pause_big", 128, "Pause"], fw: ["fwd10", 104, "Forward 10s"],
        aud: ["audio", 84, "Audio"], cc: ["subs", 84, "Subtitles"], qual: ["quality", 84, "Quality"]
    }
    m.b = {}
    m.cap = {}
    for each id in m.order
        b = NewRound(id, spec[id][0], spec[id][1])
        holder.appendChild(b)
        m.b[id] = b
        c = caps.createChild("Label")
        c.font = Font("SemiBold", 22)
        c.color = Ink().ink2
        c.width = 180
        c.horizAlign = "center"
        c.text = spec[id][2]
        m.cap[id] = c
    end for
end sub

sub place(id as string, cx as integer)
    b = m.b[id]
    b.translation = [cx - b.w / 2, 916 - b.w / 2]
    m.cap[id].translation = [cx - 90, 998]
end sub

sub layout()
    m.b.nxt.visible = hasNext()
    m.cap.nxt.visible = hasNext()
    lib = (m.kind = "library")
    m.b.qual.visible = lib
    m.cap.qual.visible = lib
    ' "Start over" turns into "Skip intro" while the intro plays
    ic = m.b.over.getChild(1).getChild(3)
    if m.pillKind = "intro" then
        m.cap.over.text = "Skip intro"
        ic.uri = "pkg:/images/i_next.png"
    else
        m.cap.over.text = "Start over"
        ic.uri = "pkg:/images/i_restart.png"
    end if
    place("over", 190)
    place("nxt", 370)
    place("bk", 790)
    place("pp", 960)
    place("fw", 1130)
    if lib then
        place("aud", 1440)
        place("cc", 1590)
        place("qual", 1740)
    else
        place("aud", 1560)
        place("cc", 1720)
    end if
    playIcon()
end sub

sub playIcon()
    paused = (m.video.state = "paused")
    name = "pause_big"
    text = "Pause"
    if paused then
        name = "play_big"
        text = "Play"
    end if
    m.b.pp.getChild(1).getChild(3).uri = "pkg:/images/i_" + name + ".png"
    m.cap.pp.text = text
end sub

sub onFocusChange()
    if not m.top.hasFocus() then return
    if m.menuOpen then m.drop.setFocus(true)
end sub

' ---- Starting ----
sub onData()
    d = m.top.data
    m.d = d
    m.waitTitle.text = UCase(AnyStr(d.title))
    m.waitText.text = AnyStr(d.label)
    m.quality = "orig"
    m.audio = invalid
    m.sub = invalid
    if d.url <> invalid then
        m.kind = "torbox"
        startPlay(d.url, AnyStr(d.format), 0, invalid)
    else
        m.kind = "library"
        if Num(d.resume) < 0 then
            Api("GET", "/progress?file=" + UrlEsc(d.file), invalid, "onPlace")
        else
            m.resume = Num(d.resume)
            begin()
        end if
        Api("GET", "/skip?file=" + UrlEsc(d.file), invalid, "onSkip")
    end if
end sub

sub onPlace(ev as object)
    r = TakeTask(ev)
    m.resume = 0
    if Ok(r) then m.resume = Num(r.data.at)
    begin()
end sub

sub onSkip(ev as object)
    r = TakeTask(ev)
    if Ok(r) and type(r.data) = "roAssociativeArray" then m.skip = r.data
end sub

' The original file when the TV can play it; otherwise (or when it fails) Jellyfin's converted stream
sub begin()
    if m.quality = "orig" and canDirect(AnyStr(m.d.file)) then
        m.mode = "direct"
        url = m.global.server + "/api/stream?file=" + UrlEsc(m.d.file)
        startPlay(url, formatOf(AnyStr(m.d.file)), m.resume, ["Authorization: Bearer " + m.global.token])
    else
        m.mode = "hls"
        askWatch()
    end if
end sub

function canDirect(f as string) as boolean
    e = ExtOf(f)
    if not (e = "mkv" or e = "mp4" or e = "m4v" or e = "mov") then return false
    n = LCase(f)
    for each bad in ["xvid", "divx", "mpeg2", "vc-1", "vc1", ".avi"]
        if Instr(1, n, bad) > 0 then return false
    end for
    return true
end function

function formatOf(f as string) as string
    e = ExtOf(f)
    if e = "mkv" then return "mkv"
    if e = "mp4" or e = "m4v" or e = "mov" then return "mp4"
    return ""
end function

sub askWatch()
    m.waitText.text = Join([m.d.label, "Starting…"], "  ·  ")
    q = m.quality
    if q = "orig" then q = "1080"
    path = "/watch?file=" + UrlEsc(m.d.file) + "&q=" + q
    if m.audio <> invalid then path = path + "&audio=" + AnyStr(m.audio)
    if m.sub <> invalid then path = path + "&sub=" + AnyStr(m.sub)
    Api("GET", path, invalid, "onWatch")
end sub

sub onWatch(ev as object)
    r = TakeTask(ev)
    if Ok(r) and r.data.hls <> invalid then
        m.hls = r.data
        if r.data.skip <> invalid then m.skip = r.data.skip
        m.audio = r.data.audioOn
        m.sub = r.data.subOn
        startPlay(m.global.server + r.data.hls, "hls", m.resume, invalid)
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

sub startPlay(url as string, fmt as string, from as float, headers as dynamic)
    c = CreateObject("roSGNode", "ContentNode")
    c.url = url
    c.title = AnyStr(m.d.title)
    if AnyStr(m.d.label) <> "" and AnyStr(m.d.label) <> AnyStr(m.d.title) then c.secondaryTitle = AnyStr(m.d.label)
    if fmt <> "" then c.streamFormat = fmt
    if from > 30 then c.playStart = from
    if headers <> invalid then c.httpHeaders = headers
    m.video.content = c
    m.video.control = "play"
    if not m.menuOpen then m.hold.setFocus(true)
end sub


sub onState()
    s = m.video.state
    m.buffering.visible = (s = "buffering" and not m.waitBox.visible)
    playIcon()
    if s = "playing" then
        m.waitBox.visible = false
        if m.d.file <> invalid then m.tick.control = "start"
        ' The controls show themselves when a video starts, with Play/Pause ready
        if not m.hinted then
            m.hinted = true
            m.cur = "pp"
            showControls("btns")
        else if m.shown then
            kickIdle()
        end if
    else if s = "paused" then
        m.idle.control = "stop"
    else if s = "finished" then
        saveProgress()
        m.tick.control = "stop"
        playNext()
    else if s = "error" then
        if m.kind = "library" and m.mode = "direct" then
            ' The TV couldn't play the file as it is: let Jellyfin convert it
            m.mode = "hls"
            m.resume = m.video.position
            m.waitBox.visible = true
            m.waitText.text = "Switching to a TV-friendly stream…"
            askWatch()
            return
        end if
        m.tick.control = "stop"
        m.waitBox.visible = true
        msg = "This video won't play on the TV."
        if m.video.errorMsg <> invalid and m.video.errorMsg <> "" then msg = msg + " (" + m.video.errorMsg + ")"
        if m.kind = "torbox" then msg = msg + " Try another 1080p copy."
        m.waitText.text = msg
        Say(msg)
    end if
end sub

' ---- The controls ----
function pad2(n as integer) as string
    if n < 10 then return "0" + n.toStr()
    return n.toStr()
end function

function hms(sec as dynamic) as string
    s = Int(Num(sec))
    if s < 0 then s = 0
    h = Int(s / 3600)
    mm = Int((s mod 3600) / 60)
    ss = s mod 60
    if h > 0 then return h.toStr() + ":" + pad2(mm) + ":" + pad2(ss)
    return mm.toStr() + ":" + pad2(ss)
end function

sub showControls(zone as string)
    m.zone = zone
    title = AnyStr(m.d.title)
    m.osdTitle.text = UCase(title)
    under = ""
    if AnyStr(m.d.label) <> title then under = AnyStr(m.d.label)
    m.osdSub.text = under
    dt = CreateObject("roDateTime")
    dt.toLocalTime()
    hh = dt.getHours()
    ap = "a.m."
    if hh >= 12 then ap = "p.m."
    if hh = 0 then hh = 12
    if hh > 12 then hh = hh - 12
    m.clock.text = hh.toStr() + ":" + pad2(dt.getMinutes()) + " " + ap
    layout()
    m.pillBox.visible = false
    if not m.shown then
        m.shown = true
        m.gone.control = "stop"
        m.osd.visible = true
        Glide(m.osd, "opacity", 1.0, 0.25)
        m.dock.translation = [0, 60]
        Glide(m.dock, "translation", [0.0, 0.0], 0.4, 0.0, "outQuart")
    end if
    focusZone(m.zone)
    kickIdle()
end sub

sub hideControls()
    m.shown = false
    m.zone = "btns"
    m.cur = "pp"
    m.idle.control = "stop"
    Glide(m.osd, "opacity", 0.0, 0.28)
    Glide(m.dock, "translation", [0.0, 50.0], 0.3, 0.0, "inCubic")
    m.gone.control = "stop"
    m.gone.control = "start"
    if m.pillKind <> "" then m.pillBox.visible = true
end sub

sub afterHide()
    if not m.shown then m.osd.visible = false
end sub

sub kickIdle()
    m.idle.control = "stop"
    if m.video.state = "playing" then m.idle.control = "start"
end sub

sub onIdle()
    if m.video.state = "playing" and not m.menuOpen then hideControls()
end sub

sub focusZone(z as string)
    m.zone = z
    if not m.b[m.cur].visible then m.cur = "pp"
    for each id in m.order
        on = (z = "btns" and m.cur = id)
        ButtonFocus(m.b[id], on)
        c = m.cap[id]
        if on then c.color = Ink().ink else c.color = Ink().ink3
    end for
    size = 34
    if z = "bar" then size = 56
    m.knob.width = size
    m.knob.height = size
    drawBar(m.video.position)
    if not m.menuOpen then m.hold.setFocus(true)
end sub

' Left/Right along the row of controls, skipping the hidden ones
sub walk(by as integer)
    at = 0
    for i = 0 to m.order.count() - 1
        if m.order[i] = m.cur then at = i
    end for
    i = at + by
    while i >= 0 and i < m.order.count()
        if m.b[m.order[i]].visible then
            m.cur = m.order[i]
            exit while
        end if
        i = i + by
    end while
    focusZone("btns")
end sub

sub drawBar(atPos as float)
    dur = m.video.duration
    at = atPos
    if m.scrubbing then at = m.scrubTo
    f = 0.0
    if dur > 0 then f = at / dur
    if f > 1 then f = 1
    if f < 0 then f = 0
    w = 1320 * f
    m.fill.visible = (w >= 10)
    if w >= 10 then m.fill.width = w
    half = m.knob.width / 2
    m.knob.translation = [300 + w - half, 821 - half]
    m.tNow.text = hms(at)
    if dur > 0 then m.tLeft.text = "-" + hms(dur - at) else m.tLeft.text = ""
    m.scrubBox.visible = m.scrubbing
    if m.scrubbing then
        m.scrubLbl.text = hms(at)
        m.scrubBox.translation = [300 + w - 90, 712]
    end if
end sub

' Jump by exactly this many seconds per press; the video moves once you stop pressing
sub skipBy(sec as float)
    if not m.scrubbing then
        m.scrubbing = true
        m.scrubTo = m.video.position
    end if
    m.scrubTo = m.scrubTo + sec
    if m.scrubTo < 0 then m.scrubTo = 0
    if m.video.duration > 0 and m.scrubTo > m.video.duration - 5 then m.scrubTo = m.video.duration - 5
    drawBar(m.scrubTo)
    total = Int(m.scrubTo - m.video.position)
    icon = "fwd10"
    text = "+" + total.toStr() + "s"
    if total < 0 then
        icon = "back10"
        text = total.toStr() + "s"
    end if
    showFlash(icon, text)
    m.seekWait.control = "stop"
    m.seekWait.control = "start"
end sub

sub doSeek()
    if not m.scrubbing then return
    m.video.seek = m.scrubTo
    m.scrubbing = false
    drawBar(m.scrubTo)
    kickIdle()
end sub

sub showFlash(icon as string, text as string)
    m.flashIcon.uri = "pkg:/images/i_" + icon + ".png"
    m.flashText.text = text
    m.flash.visible = true
    Glide(m.flash, "opacity", 1.0, 0.14)
    t = m.top.findNode("flashTimer")
    t.control = "stop"
    t.control = "start"
end sub

sub hideFlash()
    Glide(m.flash, "opacity", 0.0, 0.25)
end sub

sub togglePause()
    if m.video.state = "paused" then
        m.video.control = "resume"
        showFlash("play_big", "Play")
    else
        m.video.control = "pause"
        showFlash("pause_big", "Paused")
    end if
end sub

sub act(id as string)
    if id = "pp" then
        togglePause()
    else if id = "bk" then
        skipBy(-10)
    else if id = "fw" then
        skipBy(10)
    else if id = "over" then
        if m.pillKind = "intro" then
            skipIntro()
        else
            m.video.seek = 0
            showFlash("restart", "Start over")
        end if
    else if id = "nxt" then
        playNext()
    else
        openMenu(id)
    end if
end sub

sub skipIntro()
    if m.skip <> invalid and m.skip.intro <> invalid then m.video.seek = Num(m.skip.intro[1])
    m.dismissed["intro"] = true
    hidePill()
end sub

' ---- Skip intro, next episode ----
sub onPosition()
    p = m.video.position
    if m.shown and not m.scrubbing then drawBar(p)
    if m.skip <> invalid and m.skip.intro <> invalid and m.skip.intro.count() = 2 then
        a = Num(m.skip.intro[0])
        b = Num(m.skip.intro[1])
        if p >= a and p < b - 3 then
            if m.pillKind = "" and not m.dismissed.doesExist("intro") then showPill("intro", "Skip intro")
        else if m.pillKind = "intro" then
            hidePill()
        end if
    end if
    if hasNext() and m.skip <> invalid and m.skip.outro <> invalid and m.skip.outro.count() = 2 then
        if p >= Num(m.skip.outro[0]) and m.pillKind = "" and not m.dismissed.doesExist("next") then showPill("next", "Next episode")
    end if
end sub

function hasNext() as boolean
    q = m.d.queue
    return q <> invalid and m.d.index <> invalid and Int(Num(m.d.index)) + 1 < q.count()
end function

sub showPill(kind as string, text as string)
    while m.pillBox.getChildCount() > 0
        m.pillBox.removeChildIndex(0)
    end while
    b = NewButton(text + "  ·  OK", kind, "next")
    m.pillBox.appendChild(b)
    ButtonFocus(b, true, true)
    m.pillBox.translation = [1824 - b.w, 900]
    m.pillKind = kind
    m.pillBox.visible = not m.shown
    if m.shown then
        layout()
    else
        Rise(m.pillBox, [1824 - b.w, 900], 30)
    end if
end sub

sub hidePill()
    m.pillBox.visible = false
    m.pillKind = ""
    if m.shown then layout()
end sub

sub showHint(text as string)
    m.hintText.text = text
    m.hint.visible = true
    m.top.findNode("hintIn").control = "start"
    t = m.top.findNode("hintTimer")
    t.control = "stop"
    t.control = "start"
end sub

sub hideHint()
    m.hint.visible = false
end sub

' ---- Audio, subtitles, quality ----
function langName(code as string) as string
    names = { eng: "English", en: "English", hin: "Hindi", hi: "Hindi", jpn: "Japanese", ja: "Japanese", spa: "Spanish", es: "Spanish", fre: "French", fra: "French", fr: "French", ger: "German", deu: "German", de: "German", ita: "Italian", it: "Italian", kor: "Korean", ko: "Korean", chi: "Chinese", zho: "Chinese", zh: "Chinese", por: "Portuguese", pt: "Portuguese", rus: "Russian", ru: "Russian", tam: "Tamil", ta: "Tamil", tel: "Telugu", te: "Telugu", ara: "Arabic", ar: "Arabic", guj: "Gujarati", gu: "Gujarati", mal: "Malayalam", ml: "Malayalam", kan: "Kannada", kn: "Kannada", ben: "Bengali", bn: "Bengali", mar: "Marathi", mr: "Marathi", pan: "Punjabi", pa: "Punjabi", urd: "Urdu", ur: "Urdu", tha: "Thai", th: "Thai", tur: "Turkish", tr: "Turkish", pol: "Polish", pl: "Polish", dut: "Dutch", nld: "Dutch", nl: "Dutch", swe: "Swedish", sv: "Swedish", ind: "Indonesian", id: "Indonesian", vie: "Vietnamese", vi: "Vietnamese" }
    c = LCase(code)
    if names.doesExist(c) then return names[c]
    if c = "" or c = "und" then return ""
    return UCase(code)
end function

' What the menu lists right now: from the file itself when playing directly, from Radiant when Jellyfin converts
function lists() as object
    out = { audio: [], subs: [], quality: [] }
    if m.mode = "hls" and m.hls <> invalid then
        if m.hls.audio <> invalid then
            for each a in m.hls.audio
                out.audio.push({ label: AnyStr(a.label), key: a.index, on: Num(a.index) = Num(m.audio) and m.audio <> invalid })
            end for
        end if
        out.subs.push({ label: "Off", key: "off", on: AnyStr(m.sub) = "off" or m.sub = invalid })
        if m.hls.subs <> invalid then
            for each s in m.hls.subs
                out.subs.push({ label: AnyStr(s.label), key: s.index, on: AnyStr(s.index) = AnyStr(m.sub) })
            end for
        end if
    else
        cur = AnyStr(m.video.currentAudioTrack)
        tracks = m.video.availableAudioTracks
        if tracks = invalid then tracks = []
        for each a in tracks
            label = Join([langName(AnyStr(a.Language)), AnyStr(a.Name), AnyStr(a.Format)], "  ·  ")
            if label = "" then label = "Track " + AnyStr(a.Track)
            out.audio.push({ label: label, key: a.Track, on: AnyStr(a.Track) = cur })
        end for
        subsOn = (m.video.globalCaptionMode = "On")
        out.subs.push({ label: "Off", key: "off", on: not subsOn })
        curSub = AnyStr(m.video.currentSubtitleTrack)
        tracks = m.video.availableSubtitleTracks
        if tracks = invalid then tracks = []
        for each s in tracks
            label = Join([langName(AnyStr(s.Language)), AnyStr(s.Description)], "  ·  ")
            if label = "" then label = AnyStr(s.TrackName)
            out.subs.push({ label: label, key: s.TrackName, on: subsOn and AnyStr(s.TrackName) = curSub })
        end for
    end if
    if m.kind = "library" then
        for each q in [["orig", "Original"], ["1080", "1080p"], ["720", "720p"], ["480", "480p (slow Wi-Fi)"]]
            out.quality.push({ label: q[1], key: q[0], on: m.quality = q[0] })
        end for
    end if
    return out
end function

sub onTracks()
    ' First time the tracks are known: English subtitles when the audio isn't English
    if m.autoSubsDone or m.mode = "hls" then return
    auds = m.video.availableAudioTracks
    subs = m.video.availableSubtitleTracks
    if auds = invalid or auds.count() = 0 then return
    m.autoSubsDone = true
    cur = invalid
    for each a in auds
        if AnyStr(a.Track) = AnyStr(m.video.currentAudioTrack) then cur = a
    end for
    if cur = invalid then cur = auds[0]
    if langName(AnyStr(cur.Language)) = "English" or subs = invalid then return
    for each s in subs
        if langName(AnyStr(s.Language)) = "English" then
            m.video.subtitleTrack = s.TrackName
            m.video.globalCaptionMode = "On"
            showHint("English subtitles on  ·  press ★ to change")
            return
        end if
    end for
end sub

' The drop-down above Audio, Subtitles or Quality
sub openMenu(want as string)
    L = lists()
    if want = "aud" then
        items = L.audio
        title = "AUDIO LANGUAGE"
        if items.count() = 0 then items = [{ label: "Default", key: invalid, on: true }]
    else if want = "cc" then
        items = L.subs
        title = "SUBTITLES"
        if items.count() <= 1 then title = "SUBTITLES  ·  NONE IN THIS COPY"
        if items.count() = 0 then items = [{ label: "Off", key: "off", on: true }]
    else
        items = L.quality
        title = "QUALITY"
    end if
    if items.count() = 0 then return
    m.menuKind = want
    m.menuItems = items
    m.menuOpen = true
    m.idle.control = "stop"
    m.cur = want
    showControls("btns")
    m.idle.control = "stop"
    width = 560
    x = m.b[want].translation[0] + m.b[want].w / 2 - width / 2
    if x + width > 1840 then x = 1840 - width
    rows = []
    for each it in items
        rows.push({ label: it.label, note: "", on: it.on })
    end for
    m.drop.translation = [x, 840]
    m.drop.visible = true
    m.drop.setup = { title: title, items: rows, width: width, up: true }
    m.drop.setFocus(true)
end sub

sub closeMenu()
    m.menuOpen = false
    m.drop.visible = false
    m.hold.setFocus(true)
    focusZone(m.zone)
    kickIdle()
end sub

sub onMenuPick()
    it = m.menuItems[m.drop.picked]
    if m.menuKind = "aud" then
        if it.key <> invalid then
            if m.mode = "hls" then
                m.audio = it.key
                restartHls()
            else
                m.video.audioTrack = it.key
            end if
        end if
    else if m.menuKind = "cc" then
        if m.mode = "hls" then
            m.sub = it.key
            restartHls()
        else if AnyStr(it.key) = "off" then
            m.video.globalCaptionMode = "Off"
        else
            m.video.subtitleTrack = it.key
            m.video.globalCaptionMode = "On"
        end if
    else
        m.quality = it.key
        m.resume = m.video.position
        m.tries = 0
        begin()
    end if
    closeMenu()
    showHint(it.label)
end sub

' Jellyfin builds the stream with the chosen tracks, so it starts again from the same moment
sub restartHls()
    m.resume = m.video.position
    m.tries = 0
    askWatch()
end sub

' ---- Progress, next episode ----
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

sub playNext()
    if not hasNext() then
        m.top.getScene().callFunc("back", {})
        return
    end if
    saveProgress()
    i = Int(Num(m.d.index)) + 1
    f = m.d.queue[i]
    nd = {}
    nd.append(m.d)
    nd.file = f.file
    nd.label = AnyStr(f.label)
    nd.index = i
    nd.resume = 0
    m.d = nd
    m.pillKind = ""
    m.pillBox.visible = false
    m.dismissed = {}
    m.skip = invalid
    m.autoSubsDone = false
    m.waitBox.visible = true
    m.waitTitle.text = UCase(AnyStr(nd.title))
    m.waitText.text = AnyStr(nd.label)
    m.resume = 0
    m.tries = 0
    Api("GET", "/skip?file=" + UrlEsc(nd.file), invalid, "onSkip")
    begin()
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if m.menuOpen then return true
    if key = "back" then
        if m.shown and not m.waitBox.visible then
            hideControls()
            return true
        end if
        saveProgress()
        m.tick.control = "stop"
        m.retry.control = "stop"
        m.video.control = "stop"
        return false
    end if
    if m.waitBox.visible then return true
    if key = "play" then
        togglePause()
        showControls(m.zone)
    else if key = "rewind" then
        showControls("bar")
        skipBy(-30)
    else if key = "fastforward" then
        showControls("bar")
        skipBy(30)
    else if key = "replay" then
        skipBy(-10)
    else if not m.shown then
        if key = "OK" and m.pillBox.visible then
            if m.pillKind = "intro" then skipIntro() else playNext()
        else if key = "left" then
            showControls("bar")
            skipBy(-10)
        else if key = "right" then
            showControls("bar")
            skipBy(10)
        else if key = "up" then
            showControls("bar")
        else if key = "options" then
            openMenu("cc")
        else
            m.cur = "pp"
            showControls("btns")
        end if
    else
        kickIdle()
        if key = "options" then
            openMenu("cc")
        else if m.zone = "bar" then
            if key = "left" then
                skipBy(-10)
            else if key = "right" then
                skipBy(10)
            else if key = "down" then
                focusZone("btns")
            else if key = "OK" then
                togglePause()
            end if
        else
            if key = "left" then
                walk(-1)
            else if key = "right" then
                walk(1)
            else if key = "up" then
                focusZone("bar")
            else if key = "OK" then
                act(m.cur)
            end if
        end if
    end if
    return true
end function
