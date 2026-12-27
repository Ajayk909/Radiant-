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
    mh.text = "Left and right to move between lists  ·  OK to choose  ·  Back to close"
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
    if m.top.hasFocus() then
        if m.menu.visible then
            focusCol()
        else if m.pillBox.visible then
            m.pillBox.setFocus(true)
        else
            m.video.setFocus(true)
        end if
    end if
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
        start(d.url, AnyStr(d.format), 0, invalid)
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
        start(url, formatOf(AnyStr(m.d.file)), m.resume, ["Authorization: Bearer " + m.global.token])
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
        start(m.global.server + r.data.hls, "hls", m.resume, invalid)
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

sub start(url as string, fmt as string, from as float, headers as dynamic)
    c = CreateObject("roSGNode", "ContentNode")
    c.url = url
    c.title = AnyStr(m.d.title)
    if AnyStr(m.d.label) <> "" and AnyStr(m.d.label) <> AnyStr(m.d.title) then c.secondaryTitle = AnyStr(m.d.label)
    if fmt <> "" then c.streamFormat = fmt
    if from > 30 then c.playStart = from
    if headers <> invalid then c.httpHeaders = headers
    m.video.content = c
    m.video.control = "play"
    if not m.menu.visible then m.video.setFocus(true)
end sub

sub onState()
    s = m.video.state
    if s = "playing" then
        m.waitBox.visible = false
        if m.d.file <> invalid then m.tick.control = "start"
        if not m.hinted then
            m.hinted = true
            showHint("Press ★ or Down for audio and subtitles")
        end if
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
        if m.kind = "torbox" then msg = msg + " Try a 1080p copy that isn't XviD."
        m.waitText.text = msg
        Say(msg)
    end if
end sub

' ---- Skip intro, next episode ----
sub onPosition()
    p = m.video.position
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
    b = NewButton(text, kind)
    ButtonFocus(b, true)
    m.pillBox.appendChild(b)
    m.pillBox.translation = [1824 - b.w, 880]
    m.pillBox.visible = true
    m.pillKind = kind
    if not m.menu.visible then m.pillBox.setFocus(true)
end sub

sub hidePill()
    m.pillBox.visible = false
    m.pillKind = ""
    if not m.menu.visible then m.video.setFocus(true)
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

sub openMenu()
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
    m.menu.visible = true
    focusCol()
end sub

sub focusCol()
    m.menuLists[m.colAt].list.setFocus(true)
end sub

sub closeMenu()
    m.menu.visible = false
    m.video.setFocus(true)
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
    hidePill()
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
            return true
        else if key = "left" and m.colAt > 0 then
            m.colAt = m.colAt - 1
            focusCol()
            return true
        else if key = "right" and m.colAt < m.menuLists.count() - 1 then
            m.colAt = m.colAt + 1
            focusCol()
            return true
        end if
        return true
    end if
    if m.pillBox.visible and m.pillBox.isInFocusChain() then
        if key = "OK" then
            if m.pillKind = "intro" then
                m.video.seek = Num(m.skip.intro[1])
            else if m.pillKind = "next" then
                playNext()
                return true
            end if
            m.dismissed[m.pillKind] = true
            hidePill()
            return true
        else if key = "back" or key = "up" or key = "down" or key = "left" or key = "right" then
            m.dismissed[m.pillKind] = true
            hidePill()
            if key <> "back" then return true
        end if
    end if
    if key = "options" or key = "down" then
        openMenu()
        return true
    end if
    if key = "back" then
        saveProgress()
        m.tick.control = "stop"
        m.retry.control = "stop"
        m.video.control = "stop"
        return false
    end if
    return false
end function
