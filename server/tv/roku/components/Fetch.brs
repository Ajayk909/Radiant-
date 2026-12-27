sub init()
    m.top.functionName = "fetchNow"
end sub

sub fetchNow()
    r = m.top.request
    x = CreateObject("roUrlTransfer")
    port = CreateObject("roMessagePort")
    x.SetMessagePort(port)
    x.SetUrl(r.url)
    if LCase(Left(r.url, 6)) = "https:" then
        x.SetCertificatesFile("common:/certs/ca-bundle.crt")
        x.InitClientCertificates()
    end if
    x.EnableEncodings(true)
    x.RetainBodyOnError(true)
    x.AddHeader("Accept", "application/json")
    token = m.global.token
    if token <> invalid and token <> "" then x.AddHeader("Authorization", "Bearer " + token)

    method = "GET"
    if r.method <> invalid then method = UCase(r.method)
    sent = false
    if method = "GET" then
        sent = x.AsyncGetToString()
    else
        x.SetRequest(method)
        x.AddHeader("Content-Type", "application/json")
        body = "{}"
        if r.body <> invalid then body = FormatJson(r.body)
        sent = x.AsyncPostFromString(body)
    end if

    out = { status: 0, tag: r.tag, error: "" }
    if not sent then
        out.error = "Couldn't reach Radiant."
        m.top.response = out
        return
    end if
    msg = wait(30000, port)
    if type(msg) = "roUrlEvent" then
        out.status = msg.GetResponseCode()
        text = msg.GetString()
        if text <> invalid and text <> "" then
            data = ParseJson(text)
            if data <> invalid then out.data = data
        end if
        if out.status < 0 then
            out.error = "Couldn't reach Radiant. Is the PC on?"
            out.status = 0
        else if out.status >= 400 then
            out.error = "Something went wrong (" + out.status.toStr() + ")."
            if out.data <> invalid and type(out.data) = "roAssociativeArray" and out.data.error <> invalid then out.error = out.data.error
        end if
    else
        x.AsyncCancel()
        out.error = "Radiant took too long to answer."
    end if
    m.top.response = out
end sub
