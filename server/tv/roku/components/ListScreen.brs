sub init()
    k = Ink()
    m.kicker = m.top.findNode("kicker")
    m.kicker.font = Font("SemiBold", 26)
    m.kicker.color = k.acc
    m.heading = m.top.findNode("heading")
    m.heading.font = Font("ExtraBold", 60)
    m.heading.color = k.ink
    m.status = m.top.findNode("status")
    m.status.font = Font("Medium", 28)
    m.status.color = k.ink3
    m.posterName = m.top.findNode("posterName")
    m.posterName.font = Font("SemiBold", 26)
    m.posterName.color = k.ink2
    m.list = m.top.findNode("list")
    m.list.observeField("itemSelected", "onPick")
    ' Takes the focus while you're on the filters (the pills are redrawn, so focus can't live on one)
    m.hold = m.top.findNode("hold")
    m.top.findNode("again").observeField("fire", "searchTorBox")
    m.top.findNode("check").observeField("fire", "checkItem")
    m.busy = false
    m.fQ = "All"
    m.fL = "All"
    m.fAt = 0
    m.zone = "list"
    m.sig = ""
    m.fBtns = invalid
    m.filters = m.top.findNode("filters")
    m.listBox = m.top.findNode("listBox")
    m.bd = m.top.findNode("bd")
    m.bd.observeField("loadStatus", "onBd")
    m.drop = m.top.findNode("drop")
    m.drop.observeField("picked", "onFilterPicked")
    m.drop.observeField("closed", "onFilterClosed")
    m.all = []
    m.more = false
    m.top.observeField("focusedChild", "onFocusChange")
end sub

sub onFocusChange()
    if not m.top.hasFocus() then return
    if m.zone = "drop" then
        m.drop.setFocus(true)
    else if m.zone = "filters" then
        m.hold.setFocus(true)
    else
        m.list.setFocus(true)
    end if
end sub

sub onBd()
    if m.bd.loadStatus = "ready" then Glide(m.bd, "opacity", 1.0, 0.8)
end sub

sub onData()
    d = m.top.data
    m.item = d.item
    m.mode = d.mode
    it = m.item
    art = AnyStr(it.backdrop)
    if art = "" then art = AnyStr(it.poster)
    if art <> "" then m.bd.uri = SoftUrl(art)
    if it.poster <> invalid then m.top.findNode("poster").uri = it.poster
    m.posterName.text = AnyStr(it.title)
    m.heading.text = UCase(AnyStr(it.title))
    Rise(m.top.findNode("side"), [0, 0], 30, 0.0)
    if m.mode = "episodes" then
        m.kicker.text = "EPISODES"
        showEpisodes(d.files, AnyStr(d.current))
    else if m.mode = "torbox" then
        m.kicker.text = "TORBOX  ·  READY TO PLAY, NOTHING TO WAIT FOR"
        m.polls = 0
        m.status.text = "Looking for copies TorBox already has…"
        searchTorBox()
    end if
    m.list.setFocus(true)
end sub

' ---- Episodes from your library ----
sub showEpisodes(files as object, current as string)
    m.files = files
    root = CreateObject("roSGNode", "ContentNode")
    focus = 0
    i = 0
    for each f in files
        c = root.createChild("ContentNode")
        c.title = AnyStr(f.label)
        season = ""
        if f.season <> invalid then season = "Season " + AnyStr(f.season)
        c.description = Join([season, f.quality, Bytes(f.size)], "  ·  ")
        if f.file = current then focus = i
        i = i + 1
    end for
    m.list.content = root
    m.list.jumpToItem = focus
    Rise(m.listBox, [0, 0], 44, 0.08)
    m.status.text = files.count().toStr() + " episodes in your library"
end sub

' ---- TorBox: releases it already has cached ----
sub searchTorBox()
    it = m.item
    q = AnyStr(it.title)
    stream = "movies"
    if Is(it.type, "tv") then
        stream = "tv"
        if IsTrue(it.anime) then stream = "anime"
    else
        y = Year(it)
        if y <> "" then q = q + " " + y
    end if
    path = "/releases?source=torbox&q=" + UrlEsc(q) + "&stream=" + stream
    if it.id <> invalid then path = path + "&tmdbId=" + AnyStr(it.id)
    Api("GET", path, invalid, "onReleases")
end sub

sub onReleases(ev as object)
    r = TakeTask(ev)
    if m.mode <> "torbox" then return
    if not Ok(r) then
        m.status.text = r.error
        return
    end if
    items = []
    if type(r.data) = "roAssociativeArray" and r.data.items <> invalid then items = r.data.items
    if type(r.data) = "roArray" then items = r.data
    more = false
    if type(r.data) = "roAssociativeArray" then more = IsTrue(r.data.more)
    m.all = forTv(items, Is(m.item.type, "tv"))
    m.polls = m.polls + 1
    m.more = more and m.polls < 12
    applyFilters()
    if m.more then m.top.findNode("again").control = "start"
end sub

' ---- Quality and language filters ----
function filtered(wantQ as string, wantL as string) as object
    out = []
    for each x in m.all
        okQ = (wantQ = "All") or (x.qual = wantQ)
        okL = (wantL = "All")
        if not okL then
            for each l in x.langs
                if l = wantL then okL = true
            end for
        end if
        if okQ and okL then out.push(x)
    end for
    return out
end function

sub applyFilters()
    shown = filtered(m.fQ, m.fL)
    sig = shown.count().toStr() + ":"
    for each x in shown
        sig = sig + AnyStr(x.title) + AnyStr(x.size) + ";"
    end for
    m.releases = shown
    ' Only rebuild the rows when they really changed, so nothing flickers while TorBox is still looking
    if sig <> m.sig then
        fresh = (m.sig = "")
        m.sig = sig
        keep = m.list.itemFocused
        root = CreateObject("roSGNode", "ContentNode")
        for each x in shown
            c = root.createChild("ContentNode")
            c.title = AnyStr(x.title)
            c.description = Join([x.qual, Join(x.langs, " / "), Bytes(x.size)], "  ·  ")
            c.addFields({ badge: "TORBOX" })
        end for
        m.list.content = root
        if fresh then
            if shown.count() > 0 then
                m.list.jumpToItem = 0
                Rise(m.listBox, [0, 0], 44)
            else
                m.sig = ""
            end if
        else if keep > 0 and keep < shown.count() then
            m.list.jumpToItem = keep
        end if
    end if
    drawFilters()
    if m.more then
        m.status.text = "Still looking…  " + shown.count().toStr() + " ready"
    else if m.all.count() = 0 then
        m.status.text = "TorBox doesn't have this one ready right now."
    else if shown.count() = 0 then
        m.status.text = "None match these filters"
    else
        m.status.text = shown.count().toStr() + " ready to play"
    end if
    m.rest = m.status.text
end sub

function langsOf(name as string) as object
    n = " " + LCase(name) + " "
    found = []
    pairs = [
        ["Hindi", "(hindi|[^a-z]hin[^a-z])"], ["Tamil", "(tamil|[^a-z]tam[^a-z])"], ["Telugu", "(telugu|[^a-z]tel[^a-z])"],
        ["Malayalam", "(malayalam|[^a-z]mal[^a-z])"], ["Kannada", "(kannada|[^a-z]kan[^a-z])"], ["Punjabi", "punjabi"], ["Bengali", "bengali"], ["Gujarati", "gujarati"],
        ["Korean", "(korean|[^a-z]kor[^a-z])"], ["Japanese", "(japanese|[^a-z]jpn[^a-z]|[^a-z]jap[^a-z])"], ["Chinese", "(chinese|mandarin|cantonese)"],
        ["Spanish", "(spanish|latino|castellano|[^a-z]spa[^a-z])"], ["French", "(french|truefrench|[^a-z]vff[^a-z]|[^a-z]fre[^a-z])"], ["German", "(german|[^a-z]ger[^a-z])"],
        ["Italian", "(italian|[^a-z]ita[^a-z])"], ["Russian", "(russian|[^a-z]rus[^a-z])"], ["Ukrainian", "(ukr|ukrainian)"], ["Polish", "(polish|[^a-z]pl[^a-z])"],
        ["Portuguese", "(portuguese|dublado|pt[-._ ]?br|[^a-z]por[^a-z])"],
        ["Multi audio", "(multi|dual)"]
    ]
    for each p in pairs
        re = CreateObject("roRegex", p[1], "i")
        if re.isMatch(n) then found.push(p[0])
    end for
    if Instr(1, n, "english") > 0 or Instr(1, n, " eng ") > 0 or Instr(1, n, ".eng.") > 0 then found.unshift("English")
    ' Releases that don't say are almost always English
    if found.count() = 0 then found.push("English")
    return found
end function

sub drawFilters()
    if m.mode <> "torbox" then
        m.filters.visible = false
        m.status.translation = [500, 250]
        return
    end if
    m.filters.visible = true
    if m.fBtns = invalid then
        m.fBtns = [NewButton("Quality: All", "q", "quality", "chevron"), NewButton("Language: All", "l", "audio", "chevron")]
        for each b in m.fBtns
            m.filters.appendChild(b)
        end for
        Rise(m.filters, [500, 232], 18)
    end if
    SetButtonText(m.fBtns[0], "Quality: " + m.fQ)
    SetButtonText(m.fBtns[1], "Language: " + m.fL)
    x = 0
    for i = 0 to 1
        b = m.fBtns[i]
        b.translation = [x, 0]
        x = x + b.w + 20
        ButtonFocus(b, m.zone <> "list" and m.fAt = i)
    end for
    m.status.translation = [500 + x + 16, 250]
end sub

' The drop-down under a filter pill, with how many copies each choice would show
sub openFilter()
    if m.fAt = 0 then
        opts = ["All", "1080p", "720p", "4K"]
        cur = m.fQ
        title = "QUALITY"
    else
        opts = ["All"]
        seen = {}
        for each x in m.all
            for each l in x.langs
                if not seen.doesExist(l) then
                    seen[l] = true
                    opts.push(l)
                end if
            end for
        end for
        cur = m.fL
        title = "LANGUAGE"
    end if
    items = []
    m.opts = []
    for each o in opts
        if m.fAt = 0 then n = filtered(o, m.fL).count() else n = filtered(m.fQ, o).count()
        if o = "All" or o = cur or n > 0 then
            items.push({ label: o, note: n.toStr(), on: o = cur })
            m.opts.push(o)
        end if
    end for
    m.zone = "drop"
    m.drop.translation = [500 + m.fBtns[m.fAt].translation[0], 322]
    m.drop.visible = true
    m.drop.setup = { title: title, items: items, width: 440, up: false }
    m.drop.setFocus(true)
end sub

sub onFilterPicked()
    chosen = m.opts[m.drop.picked]
    if m.fAt = 0 then m.fQ = chosen else m.fL = chosen
    closeDrop()
    m.sig = ""
    applyFilters()
end sub

sub onFilterClosed()
    closeDrop()
end sub

sub closeDrop()
    m.drop.visible = false
    m.zone = "filters"
    m.hold.setFocus(true)
    drawFilters()
end sub

sub onPick()
    i = m.list.itemSelected
    if m.mode = "episodes" then
        f = m.files[i]
        Go("PlayerScreen", { file: f.file, label: AnyStr(f.label), title: AnyStr(m.item.title), id: m.item.id, type: m.item.type, poster: m.item.poster, resume: -1, queue: m.files, index: i })
    else if m.mode = "torbox" then
        if m.busy then return
        x = m.releases[i]
        m.busy = true
        m.pick = x
        m.top.findNode("again").control = "stop"
        m.status.text = "Getting it ready…"
        ' Quoted keys keep their capitals (Roku lowercases plain ones, and Radiant reads magnetUrl, not magneturl)
        body = { "title": AnyStr(x.title) }
        if x.magnetUrl <> invalid then body["magnetUrl"] = x.magnetUrl
        if x.downloadUrl <> invalid then body["downloadUrl"] = x.downloadUrl
        if x.hash <> invalid then body["hash"] = x.hash
        Api("POST", "/torbox/add", body, "onAdded")
    else if m.mode = "files" then
        playFile(m.videos[i])
    end if
end sub

sub onAdded(ev as object)
    r = TakeTask(ev)
    if not Ok(r) or r.data.id = invalid then
        m.busy = false
        m.status.text = r.error
        Say(r.error)
        return
    end if
    m.tbId = r.data.id
    m.checks = 0
    checkItem()
end sub

sub checkItem()
    Api("GET", "/torbox/item/" + AnyStr(m.tbId), invalid, "onItem")
end sub

sub onItem(ev as object)
    r = TakeTask(ev)
    m.checks = m.checks + 1
    if not Ok(r) then
        m.busy = false
        m.status.text = r.error
        return
    end if
    if not IsTrue(r.data.ready) then
        if m.checks > 30 then
            m.busy = false
            m.status.text = "TorBox is still fetching this one. Try another, or come back in a few minutes."
            return
        end if
        m.status.text = "Getting it ready…  " + Int(Num(r.data.progress) * 100).toStr() + "%"
        m.top.findNode("check").control = "start"
        return
    end if
    vids = []
    junk = CreateObject("roRegex", "(sample|trailer|teaser|featurette|extras)", "i")
    for each f in r.data.files
        if IsTrue(f.video) and not junk.isMatch(AnyStr(f.name)) and Num(f.size) > 50 * 1048576 then vids.push(f)
    end for
    m.busy = false
    if vids.count() = 0 then
        m.status.text = "There's no video in this one. Pick another."
    else if vids.count() = 1 then
        playFile(vids[0])
    else
        ' A season pack: pick the episode
        vids.SortBy("name")
        m.videos = vids
        m.mode = "files"
        m.zone = "list"
        drawFilters()
        m.kicker.text = "TORBOX  ·  PICK A FILE"
        root = CreateObject("roSGNode", "ContentNode")
        for each f in vids
            c = root.createChild("ContentNode")
            c.title = AnyStr(f.name)
            c.description = Join([QualityOf(AnyStr(f.name)), Bytes(f.size)], "  ·  ")
        end for
        m.list.content = root
        m.list.jumpToItem = 0
        Rise(m.listBox, [0, 0], 44)
        m.status.text = vids.count().toStr() + " videos inside"
        m.rest = m.status.text
    end if
end sub

sub playFile(f as object)
    m.playing = f
    m.status.text = "Starting…"
    Api("POST", "/torbox/play", { "id": m.tbId, "fileId": f.id, "name": AnyStr(f.name) }, "onPlayLink")
end sub

sub onPlayLink(ev as object)
    r = TakeTask(ev)
    if not Ok(r) or r.data.url = invalid then
        m.status.text = r.error
        Say(r.error)
        return
    end if
    url = AnyStr(r.data.url)
    ' Always through the address this TV already uses (the server can't always tell how it was reached)
    i = Instr(1, url, "/tb/")
    if i > 0 then url = m.global.server + Mid(url, i)
    ext = ExtOf(AnyStr(m.playing.name))
    fmt = ""
    if ext = "mkv" then fmt = "mkv"
    if ext = "mp4" or ext = "m4v" or ext = "mov" then fmt = "mp4"
    ' what the line said before "Starting…", for when you come back
    m.status.text = AnyStr(m.rest)
    Go("PlayerScreen", { url: url, format: fmt, title: AnyStr(m.item.title), label: AnyStr(m.playing.name) })
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "back" and m.mode = "files" then
        m.mode = "torbox"
        m.zone = "list"
        m.kicker.text = "TORBOX  ·  READY TO PLAY, NOTHING TO WAIT FOR"
        m.more = false
        m.sig = ""
        applyFilters()
        m.list.setFocus(true)
        return true
    end if
    if not press then return false
    if m.mode = "torbox" then
        if m.zone = "list" and (key = "up" or key = "left") then
            m.zone = "filters"
            m.hold.setFocus(true)
            drawFilters()
            return true
        else if m.zone = "filters" then
            if key = "left" and m.fAt > 0 then
                m.fAt = 0
                drawFilters()
            else if key = "right" and m.fAt < 1 then
                m.fAt = 1
                drawFilters()
            else if key = "OK" then
                openFilter()
            else if key = "down" or key = "back" then
                m.zone = "list"
                drawFilters()
                m.list.setFocus(true)
            end if
            return true
        end if
    end if
    return false
end function


' For the TV: no cinema recordings or old XviD files (they look bad or stutter), and 1080p first, then 720p, then 4K
function forTv(items as object, isShow as boolean) as object
    bad = CreateObject("roRegex", "(^|[._ \-\[(])(cam|hdcam|camrip|ts|hdts|telesync|tc|telecine|xvid|divx|trailer|teaser|sample|featurette|extras|promo|behind[._ ]the[._ ]scenes)([._ \-\])]|$)", "i")
    out = []
    for each x in items
        name = AnyStr(x.title)
        tiny = (not isShow) and Num(x.size) > 0 and Num(x.size) < 400 * 1048576
        if not bad.isMatch(name) and not tiny then
            q = QualityOf(name)
            x.qual = q
            x.langs = langsOf(name)
            r = 3
            if q = "1080p" then r = 0
            if q = "720p" then r = 1
            if q = "4K" then r = 2
            x.rank = r
            out.push(x)
        end if
    end for
    out.SortBy("rank")
    return out
end function
