sub init()
    k = Ink()
    m.video = m.top.findNode("video")
    m.video.setCertificatesFile("common:/certs/ca-bundle.crt")
    m.video.initClientCertificates()
    m.video.observeField("state", "onState")
    m.video.observeField("position", "onPosition")
    m.video.observeField("availableAudioTracks", "onTracks")
    m.video.observeField("availableSubtitleTracks", "onTracks")
    m.waitBox = m.top.findNode("wait")
    m.waitTitle = m.top.findNode("waitTitle")
    m.waitTitle.font = Font("ExtraBold", 56)
    m.waitTitle.color = k.ink
    m.waitText = m.top.findNode("waitText")
    m.waitText.font = Font("Medium", 30)
    m.waitText.color = k.ink2
    m.buffering = m.top.findNode("buffering")
    m.buffering.font = Font("SemiBold", 34)
    m.buffering.color = k.ink
    m.hint = m.top.findNode("hint")
    m.hintText = m.top.findNode("hintText")
    m.hintText.font = Font("SemiBold", 26)
    m.hintText.color = k.ink
    m.top.findNode("hintTimer").observeField("fire", "hideHint")
    m.pillBox = m.top.findNode("pill")
    m.menu = m.top.findNode("menu")
    m.cols = m.top.findNode("cols")
    mh = m.top.findNode("menuHint")
    mh.font = Font("Regular", 24)
    mh.color = k.ink3
    mh.text = "Left and right: other lists  ·  OK: choose  ·  Back: close"

    ' The controls
    m.osd = m.top.findNode("osd")
    m.osdTitle = m.top.findNode("osdTitle")
    m.osdTitle.font = Font("ExtraBold", 56)
    m.osdTitle.color = k.ink
    m.osdSub = m.top.findNode("osdSub")
    m.osdSub.font = Font("Medium", 30)
    m.osdSub.color = k.ink2
    m.clock = m.top.findNode("clock")
    m.clock.font = Font("SemiBold", 30)
    m.clock.color = k.ink2
    m.fill = m.top.findNode("fill")
    m.knob = m.top.findNode("knob")
    m.scrubLbl = m.top.findNode("scrub")
    m.scrubLbl.font = Font("Bold", 30)
    m.scrubLbl.color = k.ink
    m.tNow = m.top.findNode("tNow")
    m.tNow.font = Font("SemiBold", 26)
    m.tNow.color = k.ink
    m.tLeft = m.top.findNode("tLeft")
    m.tLeft.font = Font("SemiBold", 26)
    m.tLeft.color = k.ink2
    m.btnBox = m.top.findNode("btns")
    m.btns = []
    m.btnAt = 0
    m.zone = "bar"
    m.idle = m.top.findNode("idle")
    m.idle.observeField("fire", "onIdle")
    m.seekWait = m.top.findNode("seekWait")
    m.seekWait.observeField("fire", "doSeek")
    m.scrubbing = false
    m.lastScrub = 0
    m.scrubRun = 0
    m.clockTimer = CreateObject("roTimespan")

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

sub onFocusChange()
    if m.top.hasFocus() and m.menu.visible then focusCol()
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
    if not m.menu.visible then m.top.setFocus(true)
end sub


sub onState()
    s = m.video.state
    m.buffering.visible = (s = "buffering" and not m.waitBox.visible)
    if s = "playing" then
        m.waitBox.visible = false
        if m.d.file <> invalid then m.tick.control = "start"
        if not m.hinted then
            m.hinted = true
            showOsd()
        end if
        if m.osd.visible then
            buildButtons()
            kickIdle()
        end if
    else if s = "paused" then
        if m.osd.visible then buildButtons()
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

sub showOsd()
    m.osdTitle.text = UCase(AnyStr(m.d.title))
    sub1 = ""
    if AnyStr(m.d.label) <> AnyStr(m.d.title) then sub1 = AnyStr(m.d.label)
    m.osdSub.text = sub1
    dt = CreateObject("roDateTime")
    dt.toLocalTime()
    hh = dt.getHours()
    ap = "a.m."
    if hh >= 12 then ap = "p.m."
    if hh = 0 then hh = 12
    if hh > 12 then hh = hh - 12
    mi = dt.getMinutes()
    mis = mi.toStr()
    if mi < 10 then mis = "0" + mis
    m.clock.text = hh.toStr() + ":" + mis + " " + ap
    buildButtons()
    drawBar(m.video.position)
    if not m.osd.visible then
        m.osd.visible = true
        m.top.findNode("osdIn").control = "start"
    end if
    if m.pillBox.visible then m.pillBox.visible = false
    focusZone(m.zone)
    kickIdle()
end sub

sub hideOsd()
    m.osd.visible = false
    m.osd.opacity = 0
    m.zone = "bar"
    m.idle.control = "stop"
    if m.pillKind <> "" then m.pillBox.visible = true
end sub

sub kickIdle()
    m.idle.control = "stop"
    if m.video.state = "playing" then m.idle.control = "start"
end sub

sub onIdle()
    if m.video.state = "playing" and not m.menu.visible then hideOsd()
end sub

sub buildButtons()
    keep = ""
    if m.btns.count() > 0 and m.btnAt < m.btns.count() then keep = m.btns[m.btnAt].id
    while m.btnBox.getChildCount() > 0
        m.btnBox.removeChildIndex(0)
    end while
    m.btns = []
    pp = "Pause"
    if m.video.state = "paused" then pp = "Play"
    m.btns.push(NewButton(pp, "pp"))
    m.btns.push(NewButton("Audio", "audio"))
    m.btns.push(NewButton("Subtitles", "subs"))
    if m.kind = "library" then m.btns.push(NewButton("Quality", "quality"))
    if m.pillKind = "intro" then m.btns.push(NewButton("Skip intro", "intro"))
    if hasNext() then m.btns.push(NewButton("Next episode", "next"))
    x = 0
    m.btnAt = 0
    for i = 0 to m.btns.count() - 1
        b = m.btns[i]
        b.translation = [x, 0]
        x = x + b.w + 20
        m.btnBox.appendChild(b)
        if b.id = keep then m.btnAt = i
    end for
    focusZone(m.zone)
end sub

sub focusZone(z as string)
    m.zone = z
    for i = 0 to m.btns.count() - 1
        ButtonFocus(m.btns[i], z = "btns" and i = m.btnAt)
    end for
    if z = "bar" then
        m.knob.width = 30
        m.knob.height = 30
    else
        m.knob.width = 18
        m.knob.height = 18
    end if
    drawBar(m.video.position)
    if not m.menu.visible then m.top.setFocus(true)
end sub

sub drawBar(atPos as float)
    dur = m.video.duration
    at = atPos
    if m.scrubbing then at = m.scrubTo
    f = 0.0
    if dur > 0 then f = at / dur
    if f > 1 then f = 1
    if f < 0 then f = 0
    w = 1728 * f
    m.fill.width = w
    kw = m.knob.width
    m.knob.translation = [96 + w - kw / 2, 884 - kw / 2]
    m.tNow.text = hms(at)
    if dur > 0 then m.tLeft.text = "-" + hms(dur - at) else m.tLeft.text = ""
    if m.scrubbing then
        m.scrubLbl.text = hms(at)
        m.scrubLbl.translation = [96 + w - 100, 816]
        m.scrubLbl.visible = true
    else
        m.scrubLbl.visible = false
    end if
end sub

' Left/Right jump 10 seconds; held or repeated presses jump further. The video moves when you stop pressing.
sub scrubBy(sec as float)
    now = m.clockTimer.totalMilliseconds()
    if now - m.lastScrub < 700 then m.scrubRun = m.scrubRun + 1 else m.scrubRun = 0
    m.lastScrub = now
    stepMul = [1, 1, 2, 3, 6, 6, 12]
    i = m.scrubRun
    if i > 6 then i = 6
    if not m.scrubbing then
        m.scrubbing = true
        m.scrubTo = m.video.position
    end if
    m.scrubTo = m.scrubTo + sec * stepMul[i]
    if m.scrubTo < 0 then m.scrubTo = 0
    if m.video.duration > 0 and m.scrubTo > m.video.duration - 5 then m.scrubTo = m.video.duration - 5
    drawBar(m.scrubTo)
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

sub togglePause()
    if m.video.state = "paused" then
        m.video.control = "resume"
    else
        m.video.control = "pause"
    end if
end sub

sub act(id as string)
    if id = "pp" then
        togglePause()
    else if id = "audio" or id = "subs" or id = "quality" then
        openMenu(id)
    else if id = "intro" then
        skipIntro()
    else if id = "next" then
        playNext()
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
    if m.osd.visible and not m.scrubbing then drawBar(p)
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
    b = NewButton(text + "  ·  OK", kind)
    ButtonFocus(b, true)
    m.pillBox.appendChild(b)
    m.pillBox.translation = [1824 - b.w, 880]
    m.pillKind = kind
    m.pillBox.visible = not m.osd.visible
    if m.osd.visible then buildButtons()
end sub

sub hidePill()
    m.pillBox.visible = false
    m.pillKind = ""
    if m.osd.visible then buildButtons()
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
        for each a in m.video.availableAudioTracks
            label = Join([langName(AnyStr(a.Language)), AnyStr(a.Name), AnyStr(a.Format)], "  ·  ")
            if label = "" then label = "Track " + AnyStr(a.Track)
            out.audio.push({ label: label, key: a.Track, on: AnyStr(a.Track) = cur })
        end for
        subsOn = (m.video.globalCaptionMode = "On")
        out.subs.push({ label: "Off", key: "off", on: not subsOn })
        curSub = AnyStr(m.video.currentSubtitleTrack)
        for each s in m.video.availableSubtitleTracks
            label = Join([langName(AnyStr(s.Language)), AnyStr(s.Description)], "  ·  ")
            if label = "" then label = AnyStr(s.TrackName)
            out.subs.push({ label: label, key: s.TrackName, on: subsOn and AnyStr(s.TrackName) = curSub })
        end for
    end if
    if m.kind = "library" then
        for each q in [["orig", "Original (best)"], ["1080", "1080p"], ["720", "720p"], ["480", "480p (slow Wi-Fi)"]]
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
            showHint("English subtitles on  ·  ★ to change")
            return
        end if
    end for
end sub

sub openMenu(want as string)
    while m.cols.getChildCount() > 0
        m.cols.removeChildIndex(0)
    end while
    L = lists()
    m.menuLists = []
    m.colKeys = []
    x = 0
    for each spec in [["AUDIO", "audio"], ["SUBTITLES", "subs"], ["QUALITY", "quality"]]
        items = L[spec[1]]
        if items.count() > 0 then
            g = m.cols.createChild("Group")
            g.translation = [x, 0]
            h = g.createChild("Label")
            h.font = Font("Bold", 24)
            h.color = Ink().acc
            h.text = spec[0]
            lst = g.createChild("LabelList")
            lst.translation = [0, 50]
            lst.itemSize = [500, 62]
            lst.numRows = 4
            lst.vertFocusAnimationStyle = "floatingFocus"
            lst.font = Font("SemiBold", 28)
            lst.focusedFont = Font("SemiBold", 28)
            lst.color = Ink().ink2
            lst.focusedColor = Ink().dark
            lst.focusBitmapUri = "pkg:/images/pill_on.9.png"
            root = CreateObject("roSGNode", "ContentNode")
            onAt = 0
            i = 0
            for each it in items
                c = root.createChild("ContentNode")
                if it.on then
                    c.title = "•  " + it.label
                    onAt = i
                else
                    c.title = "    " + it.label
                end if
                i = i + 1
            end for
            lst.content = root
            lst.jumpToItem = onAt
            lst.observeField("itemSelected", "onMenuPick")
            m.menuLists.push({ list: lst, kind: spec[1], items: items })
            x = x + 560
        end if
    end for
    if m.menuLists.count() = 0 then
        Say("This video has no other audio or subtitles.")
        return
    end if
    m.colAt = 0
    for i = 0 to m.menuLists.count() - 1
        if m.menuLists[i].kind = want then m.colAt = i
    end for
    m.menu.visible = true
    m.idle.control = "stop"
    focusCol()
end sub

sub focusCol()
    m.menuLists[m.colAt].list.setFocus(true)
end sub

sub closeMenu()
    m.menu.visible = false
    m.top.setFocus(true)
    focusZone(m.zone)
    kickIdle()
end sub

sub onMenuPick(ev as object)
    lst = ev.getRoSGNode()
    col = invalid
    for each c in m.menuLists
        if c.list.isSameNode(lst) then col = c
    end for
    if col = invalid then return
    it = col.items[lst.itemSelected]
    if col.kind = "audio" then
        if m.mode = "hls" then
            m.audio = it.key
            restartHls()
        else
            m.video.audioTrack = it.key
        end if
    else if col.kind = "subs" then
        if m.mode = "hls" then
            m.sub = it.key
            restartHls()
        else if AnyStr(it.key) = "off" then
            m.video.globalCaptionMode = "Off"
        else
            m.video.subtitleTrack = it.key
            m.video.globalCaptionMode = "On"
        end if
    else if col.kind = "quality" then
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
    if m.menu.visible then
        if key = "back" or key = "options" then
            closeMenu()
        else if key = "left" and m.colAt > 0 then
            m.colAt = m.colAt - 1
            focusCol()
        else if key = "right" and m.colAt < m.menuLists.count() - 1 then
            m.colAt = m.colAt + 1
            focusCol()
        end if
        return true
    end if
    if key = "back" then
        if m.osd.visible then
            hideOsd()
            return true
        end if
        saveProgress()
        m.tick.control = "stop"
        m.retry.control = "stop"
        m.video.control = "stop"
        return false
    end if
    if key = "play" then
        togglePause()
        showOsd()
        return true
    else if key = "rewind" or key = "fastforward" then
        if not m.osd.visible then showOsd()
        focusZone("bar")
        if key = "rewind" then scrubBy(-30) else scrubBy(30)
        kickIdle()
        return true
    else if key = "replay" then
        if not m.osd.visible then showOsd()
        scrubBy(-10)
        return true
    end if
    if not m.osd.visible then
        if key = "OK" and m.pillBox.visible then
            if m.pillKind = "intro" then skipIntro() else playNext()
            return true
        end if
        m.zone = "bar"
        if key = "down" or key = "options" then m.zone = "btns"
        showOsd()
        if key = "left" then scrubBy(-10)
        if key = "right" then scrubBy(10)
        return true
    end if
    kickIdle()
    if m.zone = "bar" then
        if key = "left" then
            scrubBy(-10)
        else if key = "right" then
            scrubBy(10)
        else if key = "down" or key = "options" then
            focusZone("btns")
        else if key = "OK" then
            togglePause()
        end if
    else
        if key = "left" and m.btnAt > 0 then
            m.btnAt = m.btnAt - 1
            focusZone("btns")
        else if key = "right" and m.btnAt < m.btns.count() - 1 then
            m.btnAt = m.btnAt + 1
            focusZone("btns")
        else if key = "up" then
            focusZone("bar")
        else if key = "OK" then
            act(m.btns[m.btnAt].id)
        end if
    end if
    return true
end function
