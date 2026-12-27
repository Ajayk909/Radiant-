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
    m.top.findNode("again").observeField("fire", "searchTorBox")
    m.top.findNode("check").observeField("fire", "checkItem")
    m.busy = false
    m.top.observeField("focusedChild", "onFocusChange")
end sub

sub onFocusChange()
    if m.top.hasFocus() then m.list.setFocus(true)
end sub

sub onData()
    d = m.top.data
    m.item = d.item
    m.mode = d.mode
    it = m.item
    if it.backdrop <> invalid then m.top.findNode("bd").uri = it.backdrop
    if it.poster <> invalid then m.top.findNode("poster").uri = it.poster
    m.posterName.text = AnyStr(it.title)
    m.heading.text = UCase(AnyStr(it.title))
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
    keep = m.list.itemFocused
    items = forTv(items)
    m.releases = items
    root = CreateObject("roSGNode", "ContentNode")
    for each x in items
        c = root.createChild("ContentNode")
        c.title = AnyStr(x.title)
        seeds = ""
        if x.seeders <> invalid then seeds = AnyStr(x.seeders) + " seeds"
        c.description = Join([QualityOf(AnyStr(x.title)), Bytes(x.size), seeds, x.indexer], "  ·  ")
        c.addFields({ badge: "READY" })
    end for
    m.list.content = root
    if keep > 0 and keep < items.count() then m.list.jumpToItem = keep
    m.polls = m.polls + 1
    if more and m.polls < 12 then
        m.status.text = "Still looking…  " + items.count().toStr() + " ready so far"
        m.top.findNode("again").control = "start"
    else if items.count() = 0 then
        m.status.text = "TorBox doesn't have this one ready right now."
    else
        m.status.text = items.count().toStr() + " ready to play  ·  pick one"
    end if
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
    for each f in r.data.files
        if IsTrue(f.video) then vids.push(f)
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
        m.kicker.text = "TORBOX  ·  PICK A FILE"
        root = CreateObject("roSGNode", "ContentNode")
        for each f in vids
            c = root.createChild("ContentNode")
            c.title = AnyStr(f.name)
            c.description = Join([QualityOf(AnyStr(f.name)), Bytes(f.size)], "  ·  ")
        end for
        m.list.content = root
        m.list.jumpToItem = 0
        m.status.text = vids.count().toStr() + " videos inside"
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
    m.status.text = ""
    Go("PlayerScreen", { url: url, format: fmt, title: AnyStr(m.item.title), label: AnyStr(m.playing.name) })
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if press and key = "back" and m.mode = "files" then
        m.mode = "torbox"
        m.kicker.text = "TORBOX  ·  READY TO PLAY, NOTHING TO WAIT FOR"
        m.polls = 99
        fake = { status: 200, data: { items: m.releases, more: false } }
        showReleases(fake)
        return true
    end if
    return false
end function

sub showReleases(r as object)
    root = CreateObject("roSGNode", "ContentNode")
    for each x in r.data.items
        c = root.createChild("ContentNode")
        c.title = AnyStr(x.title)
        seeds = ""
        if x.seeders <> invalid then seeds = AnyStr(x.seeders) + " seeds"
        c.description = Join([QualityOf(AnyStr(x.title)), Bytes(x.size), seeds, x.indexer], "  ·  ")
        c.addFields({ badge: "READY" })
    end for
    m.list.content = root
    m.status.text = r.data.items.count().toStr() + " ready to play  ·  pick one"
end sub

' For the TV: no cinema recordings or old XviD files (they look bad or stutter), and 1080p first, then 720p, then 4K
function forTv(items as object) as object
    bad = CreateObject("roRegex", "(^|[._ \-\[(])(cam|hdcam|camrip|ts|hdts|telesync|tc|telecine|xvid|divx)([._ \-\])]|$)", "i")
    out = []
    for each x in items
        name = AnyStr(x.title)
        if not bad.isMatch(name) then
            q = QualityOf(name)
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
