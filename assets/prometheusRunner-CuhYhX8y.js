var e=Object.create,t=Object.defineProperty,n=Object.getOwnPropertyDescriptor,r=Object.getOwnPropertyNames,i=Object.getPrototypeOf,a=Object.prototype.hasOwnProperty,o=(e,t)=>()=>(t||(e((t={exports:{}}).exports,t,t.exports),e=null),t.exports),s=(e,i,o,s)=>{if(i&&typeof i==`object`||typeof i==`function`)for(let c of r(i))!a.call(e,c)&&c!==o&&(s=n(i,c),t(e,c,{get:s&&s.get&&!s.configurable?s.get:()=>i[c],enumerable:!s||s.enumerable}));return e},c=(n,r,o)=>(o=n==null?{}:e(i(n)),s(r||!n||!n.__esModule||!a.call(n,`default`)?t(o,`default`,{value:n,enumerable:!0}):o,n)),l=`/krypthmor/assets/glue-Dlydm7r2.wasm`,u={cli:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- cli.lua
--
-- This Script contains the Code for the Prometheus CLI.

-- Configure package.path for requiring Prometheus.
local function script_path()
	local str = debug.getinfo(2, "S").source:sub(2)
	return str:match("(.*[/%\\\\])")
end
package.path = script_path() .. "?.lua;" .. package.path

local INSTALL_SCRIPT_URL = "https://raw.githubusercontent.com/prometheus-lua/Prometheus/master/install.sh"

local function run_shell(command)
	local ok = os.execute(command)
	if type(ok) == "number" then
		return ok == 0
	end
	if type(ok) == "boolean" then
		return ok
	end
	return false
end

local function get_version()
	local version = os.getenv("PROMETHEUS_LUA_VERSION")
	if version and version ~= "" then
		return version
	end
	return "dev"
end

local function print_help()
	print("Prometheus Lua CLI")
	print("Usage: prometheus-lua [command] [options] <input.lua>")
	print("")
	print("Commands:")
	print("  update                 Install latest release via installer script")
	print("  trace                  Rewrite a traceback using a source map")
	print("  --version, -v          Print CLI version")
	print("")
	print("Obfuscation options:")
	print("  --preset, --p <name>   Use preset (e.g. Minify, Medium, High)")
	print("  --config, --c <file>   Use custom config Lua file")
	print("  --out, --o <file>      Set output path")
	print("  --source-map <file>   Write a source map for generated output")
	print("  --source-map-no-sources Omit embedded source text from the map")
	print("  --Lua51                Force Lua 5.1 target")
	print("  --LuaU                 Force LuaU target")
	print("  --pretty               Pretty print output")
	print("  --nocolors             Disable colored logs")
	print("  --saveerrors           Persist parser errors to file")
end

local function run_update()
	local command
	if run_shell("command -v curl >/dev/null 2>&1") then
		command = string.format("curl -fsSL '%s' | sh", INSTALL_SCRIPT_URL)
	elseif run_shell("command -v wget >/dev/null 2>&1") then
		command = string.format("wget -qO- '%s' | sh", INSTALL_SCRIPT_URL)
	else
		io.stderr:write("Neither curl nor wget was found. Please install one of them and retry.\\n")
		os.exit(1)
	end

	print("Updating prometheus-lua using official installer")
	if not run_shell(command) then
		io.stderr:write("Update failed\\n")
		os.exit(1)
	end

	print("Update completed")
end

if arg[1] == "update" then
	run_update()
	os.exit(0)
end

if arg[1] == "--version" or arg[1] == "-v" then
	print(get_version())
	os.exit(0)
end

if arg[1] == "--help" or arg[1] == "-h" or arg[1] == "help" then
	print_help()
	os.exit(0)
end

---@diagnostic disable-next-line: different-requires
local Prometheus = require("prometheus")
Prometheus.Logger.logLevel = Prometheus.Logger.LogLevel.Info
Prometheus.Logger.errorCallback = function(...)
	local args = { ... }
	local message = table.concat(args, " ")
	io.stderr:write(Prometheus.colors(Prometheus.Config.NameUpper .. ": " .. message, "red") .. "\\n")
	os.exit(1)
end

-- Check if the file exists
local function file_exists(file)
	local f = io.open(file, "rb")
	if f then
		f:close()
	end
	return f ~= nil
end

local function read_file(file)
	local handle = io.open(file, "rb")
	if not handle then
		return nil
	end
	local content = handle:read("*a")
	handle:close()
	return content
end

local function write_file(file, content)
	local handle, err = io.open(file, "wb")
	if not handle then
		return nil, err
	end
	local ok, writeErr = handle:write(content)
	local closeOk, closeErr = handle:close()
	if not ok then
		return nil, writeErr
	end
	if closeOk == nil then
		return nil, closeErr
	end
	return true
end

local function path_basename(path)
	return (path:gsub("\\\\", "/"):match("([^/]+)$")) or path
end

local function path_info(path)
	path = (path or ""):gsub("\\\\", "/")
	local root, rest, absolute = "", path, false
	if path:match("^%a:/") then
		root, rest, absolute = path:sub(1, 2) .. "/", path:sub(4), true
	elseif path:sub(1, 1) == "/" then
		root, rest, absolute = "/", path:sub(2), true
	end
	local parts = {}
	for part in rest:gmatch("[^/]+") do
		if part == "." or part == "" then
			-- Skip redundant path components.
		elseif part == ".." then
			if #parts > 0 and parts[#parts] ~= ".." then
				parts[#parts] = nil
			elseif not absolute then
				parts[#parts + 1] = part
			end
		else
			parts[#parts + 1] = part
		end
	end
	return root, parts, absolute
end

local function normalize_path(path)
	local root, parts, absolute = path_info(path)
	local value = root .. table.concat(parts, "/")
	if value == "" then
		return "."
	end
	if absolute and #parts == 0 then
		return root
	end
	return value
end

local function path_directory(path)
	local normalized = normalize_path(path)
	local directory = normalized:match("^(.*)/[^/]*$")
	if not directory then
		return "."
	elseif directory == "" then
		return "/"
	elseif directory:match("^%a:$") then
		return directory .. "/"
	end
	return directory
end

local function relative_path(fromPath, targetPath)
	local fromRoot, fromParts, fromAbsolute = path_info(fromPath)
	local targetRoot, targetParts, targetAbsolute = path_info(targetPath)
	if fromAbsolute ~= targetAbsolute or fromRoot:lower() ~= targetRoot:lower() then
		return normalize_path(targetPath)
	end
	local common = 0
	while common < #fromParts and common < #targetParts do
		local fromPart, targetPart = fromParts[common + 1], targetParts[common + 1]
		if fromRoot:match("^%a:/$") then
			fromPart, targetPart = fromPart:lower(), targetPart:lower()
		end
		if fromPart ~= targetPart then
			break
		end
		common = common + 1
	end
	local parts = {}
	for _ = common + 1, #fromParts do
		parts[#parts + 1] = ".."
	end
	for i = common + 1, #targetParts do
		parts[#parts + 1] = targetParts[i]
	end
	return #parts > 0 and table.concat(parts, "/") or "."
end

local function is_absolute_path(path)
	path = (path or ""):gsub("\\\\", "/")
	return path:sub(1, 1) == "/" or path:match("^%a:/") ~= nil
end

local function current_directory()
	local command = package.config and package.config:sub(1, 1) == "\\\\" and "cd" or "pwd"
	local opened, handle = pcall(io.popen, command)
	if not opened or not handle then
		return nil
	end
	local directory = handle:read("*l")
	handle:close()
	if not directory or directory == "" then
		return nil
	end
	return normalize_path(directory)
end

local function leading_parent_count(path)
	local _, parts, absolute = path_info(path)
	if absolute then
		return 0
	end
	local count = 0
	for _, part in ipairs(parts) do
		if part ~= ".." then
			break
		end
		count = count + 1
	end
	return count
end

local function paths_equal(first, second)
	first = normalize_path(first)
	second = normalize_path(second)
	if is_absolute_path(first) ~= is_absolute_path(second) then
		local cwd = current_directory()
		if not cwd then
			error("Could not determine the current directory to compare file paths")
		end
		if not is_absolute_path(first) then
			first = normalize_path(cwd .. "/" .. first)
		end
		if not is_absolute_path(second) then
			second = normalize_path(cwd .. "/" .. second)
		end
	end
	if package.config and package.config:sub(1, 1) == "\\\\" then
		return first:lower() == second:lower()
	end
	return first == second
end

local function rebase_map_sources(map, mapPath)
	local mapDirectory = path_directory(mapPath)
	local cwd
	for i, source in ipairs(map.sources or {}) do
		if type(source) == "string"
			and not source:match("^[%a][%w+.-]*://")
			and not is_absolute_path(source)
		then
			local normalizedSource = normalize_path(source)
			local needsCwd = is_absolute_path(mapDirectory)
				or leading_parent_count(mapDirectory) ~= leading_parent_count(normalizedSource)
			if needsCwd then
				cwd = cwd or current_directory()
				if not cwd then
					error("Could not determine the current directory to rebase source paths")
				end
				local absoluteSource = normalize_path(cwd .. "/" .. normalizedSource)
				map.sources[i] = relative_path(mapDirectory, absoluteSource)
			else
				map.sources[i] = relative_path(mapDirectory, normalizedSource)
			end
		end
	end
end

string.split = function(str, sep)
	local fields = {}
	local pattern = string.format("([^%s]+)", sep)
	str:gsub(pattern, function(c)
		fields[#fields + 1] = c
	end)
	return fields
end

-- get all lines from a file, returns an empty
-- list/table if the file does not exist
local function lines_from(file)
	if not file_exists(file) then
		return {}
	end
	local lines = {}
	for line in io.lines(file) do
		lines[#lines + 1] = line
	end
	return lines
end

local function load_chunk(content, chunkName, environment)
	if type(loadstring) == "function" then
		local func, err = loadstring(content, chunkName)
		if not func then
			return nil, err
		end
		if environment and type(setfenv) == "function" then
			setfenv(func, environment)
		elseif environment and type(load) == "function" then
			return load(content, chunkName, "t", environment)
		end
		return func
	end

	if type(load) ~= "function" then
		return nil, "No load function available"
	end

	return load(content, chunkName, "t", environment)
end

local function run_trace()
	if arg[2] == "--help" or arg[2] == "-h" then
		print("Usage: prometheus-lua trace --map <file.map> <traceback.txt|->")
		print("Read a traceback from a file or standard input and rewrite generated locations.")
		return
	end

	local mapPath, tracebackPath
	local i = 2
	while i <= #arg do
		local current = arg[i]
		if current == "--map" then
			i = i + 1
			if not arg[i] then
				Prometheus.Logger:error('Option "--map" requires a path')
			end
			mapPath = arg[i]
		elseif current:sub(1, 1) == "-" and current ~= "-" then
			Prometheus.Logger:error(string.format('Unknown trace option "%s"', current))
		elseif tracebackPath then
			Prometheus.Logger:error(string.format('Unexpected argument "%s"', current))
		else
			tracebackPath = current
		end
		i = i + 1
	end

	if not mapPath then
		Prometheus.Logger:error('Trace requires "--map <file.map>"')
	end
	if not tracebackPath then
		Prometheus.Logger:error("Trace requires a traceback file or '-' for standard input")
	end
	local sourceMapApi = Prometheus.SourceMap
	if type(sourceMapApi) ~= "table" or type(sourceMapApi.decode) ~= "function" then
		Prometheus.Logger:error("Source map support is unavailable in this Prometheus build")
	end

	local mapJson = read_file(mapPath)
	if mapJson == nil then
		Prometheus.Logger:error(string.format('Could not read source map "%s"', mapPath))
	end
	local decoded, sourceMap = pcall(sourceMapApi.decode, mapJson)
	if not decoded then
		Prometheus.Logger:error(string.format('Invalid source map "%s": %s', mapPath, tostring(sourceMap)))
	end

	local traceback
	if tracebackPath == "-" then
		traceback = io.stdin:read("*a")
	else
		traceback = read_file(tracebackPath)
		if traceback == nil then
			Prometheus.Logger:error(string.format('Could not read traceback "%s"', tracebackPath))
		end
	end

	local Traceback = require("prometheus.traceback")
	local formattedOk, formatted = pcall(Traceback.format, traceback, sourceMap, mapPath, sourceMapApi)
	if not formattedOk then
		Prometheus.Logger:error(string.format("Could not format traceback: %s", tostring(formatted)))
	end
	io.stdout:write(formatted)
end

local function run_cli()
	if arg[1] == "trace" then
		run_trace()
		return
	end

	-- CLI
	local config, sourceFile, outFile, luaVersion, prettyPrint
	local sourceMapFile, omitSourceContent

	Prometheus.colors.enabled = true

	-- Parse Arguments
	local i = 1
	while i <= #arg do
		local curr = arg[i]
		if curr:sub(1, 2) == "--" then
			if curr == "--preset" or curr == "--p" then
				if config then
					Prometheus.Logger:warn("The config was set multiple times")
				end

				i = i + 1
				local preset = Prometheus.Presets[arg[i]]
				if not preset then
					Prometheus.Logger:error(string.format('A Preset with the name "%s" was not found!', tostring(arg[i])))
				end

				config = preset
			elseif curr == "--config" or curr == "--c" then
				i = i + 1
				local filename = tostring(arg[i])
				if not file_exists(filename) then
					Prometheus.Logger:error(string.format('The config file "%s" was not found!', filename))
				end

				local content = table.concat(lines_from(filename), "\\n")
				-- Load Config from File
				local func, err = load_chunk(content, "@" .. filename, {})
				if not func then
					Prometheus.Logger:error(string.format('Failed to parse config file "%s": %s', filename, tostring(err)))
				end
				config = func()
			elseif curr == "--out" or curr == "--o" then
				i = i + 1
				if outFile then
					Prometheus.Logger:warn("The output file was specified multiple times!")
				end
				outFile = arg[i]
			elseif curr == "--source-map" then
				i = i + 1
				if not arg[i] or arg[i]:sub(1, 2) == "--" then
					Prometheus.Logger:error('Option "--source-map" requires a path')
				end
				sourceMapFile = arg[i]
			elseif curr == "--source-map-no-sources" then
				omitSourceContent = true
			elseif curr == "--nocolors" then
				Prometheus.colors.enabled = false
			elseif curr == "--Lua51" then
				luaVersion = "Lua51"
			elseif curr == "--LuaU" then
				luaVersion = "LuaU"
			elseif curr == "--pretty" then
				prettyPrint = true
			elseif curr == "--saveerrors" then
				-- Override error callback
				Prometheus.Logger.errorCallback = function(...)
					local args = { ... }
					local message = table.concat(args, " ")
					io.stderr:write(Prometheus.colors(Prometheus.Config.NameUpper .. ": " .. message, "red") .. "\\n")

					local fileName = sourceFile:sub(-4) == ".lua" and sourceFile:sub(0, -5) .. ".error.txt"
						or sourceFile .. ".error.txt"
					local handle = io.open(fileName, "w")
					handle:write(message)
					handle:close()

					os.exit(1)
				end
			else
				Prometheus.Logger:warn(string.format('The option "%s" is not valid and therefore ignored', curr))
			end
		else
			if sourceFile then
				Prometheus.Logger:error(string.format('Unexpected argument "%s"', arg[i]))
			end
			sourceFile = tostring(arg[i])
		end
		i = i + 1
	end

	if not sourceFile then
		Prometheus.Logger:error("No input file was specified!")
	end

	if not config then
		Prometheus.Logger:warn("No config was specified, falling back to Minify preset")
		config = Prometheus.Presets.Minify
	end

	-- Add Option to override Lua Version
	config.LuaVersion = luaVersion or config.LuaVersion
	config.PrettyPrint = prettyPrint ~= nil and prettyPrint or config.PrettyPrint
	if sourceMapFile then
		config.SourceMap = true
	end
	if omitSourceContent then
		config.SourceMapIncludeSources = false
	end

	if not file_exists(sourceFile) then
		Prometheus.Logger:error(string.format('The File "%s" was not found!', sourceFile))
	end

	if not outFile then
		if sourceFile:sub(-4) == ".lua" then
			outFile = sourceFile:sub(0, -5) .. ".obfuscated.lua"
		else
			outFile = sourceFile .. ".obfuscated.lua"
		end
	end
	if not sourceMapFile and config.SourceMap == true then
		sourceMapFile = outFile .. ".map"
	end
	if sourceMapFile then
		local sameOk, sameOutput = pcall(paths_equal, sourceMapFile, outFile)
		if not sameOk then
			Prometheus.Logger:error(string.format("Could not validate source map path: %s", tostring(sameOutput)))
		end
		if sameOutput then
			Prometheus.Logger:error("The source map path must differ from the generated output path")
		end
		sameOk, sameOutput = pcall(paths_equal, sourceMapFile, sourceFile)
		if not sameOk then
			Prometheus.Logger:error(string.format("Could not validate source map path: %s", tostring(sameOutput)))
		end
		if sameOutput then
			Prometheus.Logger:error("The source map path must differ from the input source path")
		end
	end

	local source = read_file(sourceFile)
	if source == nil then
		Prometheus.Logger:error(string.format('Could not read input file "%s"', sourceFile))
	end
	local pipeline = Prometheus.Pipeline:fromConfig(config)
	local out, sourceMap = pipeline:apply(source, sourceFile)
	local sourceMapJson
	if sourceMapFile then
		if type(sourceMap) ~= "table" then
			Prometheus.Logger:error("The pipeline did not return a source map; check that source map support is enabled")
		end
		if type(Prometheus.SourceMap) ~= "table" or type(Prometheus.SourceMap.encode) ~= "function" then
			Prometheus.Logger:error("Source map support is unavailable in this Prometheus build")
		end
		sourceMap.file = path_basename(outFile)
		local rebasedOk, rebaseError = pcall(rebase_map_sources, sourceMap, sourceMapFile)
		if not rebasedOk then
			Prometheus.Logger:error(string.format("Could not rebase source paths: %s", tostring(rebaseError)))
		end
		local encoded, mapOrError = pcall(Prometheus.SourceMap.encode, sourceMap)
		if not encoded then
			Prometheus.Logger:error(string.format("Could not encode source map: %s", tostring(mapOrError)))
		end
		sourceMapJson = mapOrError
	end
	Prometheus.Logger:info(string.format('Writing output to "%s"', outFile))

	-- Write Output
	local wrote, writeError = write_file(outFile, out)
	if not wrote then
		Prometheus.Logger:error(string.format('Could not write output file "%s": %s', outFile, tostring(writeError)))
	end
	if sourceMapFile then
		wrote, writeError = write_file(sourceMapFile, sourceMapJson)
		if not wrote then
			Prometheus.Logger:error(string.format('Could not write source map "%s": %s', sourceMapFile, tostring(writeError)))
		end
	end
end

local ok, err = xpcall(run_cli, function(e)
	return tostring(e)
end)
if not ok then
	local message = tostring(err):gsub("^.-:%d+:%s*", "")
	io.stderr:write(Prometheus.colors(Prometheus.Config.NameUpper .. ": " .. message, "red") .. "\\n")
	os.exit(1)
end
`,colors:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- colors.lua
--
-- This Script provides a simple method for syntax highlighting of Lua code

local keys = {
	reset = 0,
	bright = 1,
	dim = 2,
	underline = 4,
	blink = 5,
	reverse = 7,
	hidden = 8,
	black = 30,
	pink = 91,
	red = 31,
	green = 32,
	yellow = 33,
	blue = 34,
	magenta = 35,
	cyan = 36,
	grey = 37,
	gray = 37,
	white = 97,
	blackbg = 40,
	redbg = 41,
	greenbg = 42,
	yellowbg = 43,
	bluebg = 44,
	magentabg = 45,
	cyanbg = 46,
	greybg = 47,
	graybg = 47,
	whitebg = 107,
}

local escapeString = string.char(27) .. "[%dm"
local function escapeNumber(number)
	return escapeString:format(number)
end

local settings = {
	enabled = true,
}

local function colors(str, ...)
	if not settings.enabled then
		return str
	end
	str = tostring(str or "")

	local escapes = {}
	for _, name in ipairs({ ... }) do
		table.insert(escapes, escapeNumber(keys[name]))
	end

	return escapeNumber(keys.reset) .. table.concat(escapes) .. str .. escapeNumber(keys.reset)
end

return setmetatable(settings, {
	__call = function(_, ...)
		return colors(...)
	end,
})
`,config:`-- This Script is Part of the Prometheus Obfuscator by Levno_710
--
-- config.lua
--
-- In this Script, some Global config Variables are defined

local NAME = "Prometheus";
local REVISION = "Alpha";
local VERSION = "v0.3";
local BY = "levno-710";

for _, currArg in pairs(arg) do
	if currArg == "--CI" then
		local releaseName = string.gsub(string.format("%s %s %s", NAME, REVISION, VERSION), "%s", "-")
		print(releaseName)
	end

	if currArg == "--FullVersion" then
		print(VERSION)
	end
end

-- Config Starts here
return {
	Name = NAME,
	NameUpper = string.upper(NAME),
	NameAndVersion = string.format("%s %s", NAME, VERSION),
	Version = VERSION;
	Revision = REVISION;
	-- Config Starts Here
	IdentPrefix = "__prometheus_"; -- The Prefix used for Identifiers generated by PROMETHEUS. NOTE: There should be no identifiers in the script to be obfuscated starting with that prefix, because that can lead to weird bugs

	SPACE = " "; -- The Whitespace to be used by the unparser
	TAB = "\\t"; -- The Tab Whitespace to be used by the unparser for pretty printing
}
`,highlightlua:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- highlightlua.lua
--
-- This Script provides a simple Method for Syntax Highlighting of Lua code

local Tokenizer = require("prometheus.tokenizer");
local colors = require("colors");
local TokenKind = Tokenizer.TokenKind;
local lookupify = require("prometheus.util").lookupify;

return function(code, luaVersion)
    local out = "";
    local tokenizer = Tokenizer:new({
        LuaVersion = luaVersion,
    });

    tokenizer:append(code);
    local tokens = tokenizer:scanAll();

    local nonColorSymbols = lookupify{
        ",", ";", "(", ")", "{", "}", ".", ":", "[", "]"
    }

    local defaultGlobals = lookupify{
        "string", "table", "bit32", "bit"
    }

    local currentPos = 1;
    for _, token in ipairs(tokens) do
        if token.startPos >= currentPos then
            out = out .. string.sub(code, currentPos, token.startPos);
        end
        if token.kind == TokenKind.Ident then
            if defaultGlobals[token.source] then
                out = out .. colors(token.source, "red");
            else
                out = out .. token.source;
            end
        elseif token.kind == TokenKind.Keyword then
            if token.source == "nil" then
                out = out .. colors(token.source, "yellow");
            else
                out = out .. colors(token.source, "yellow");
            end
        elseif token.kind == TokenKind.Symbol then
            if nonColorSymbols[token.source] then
                out = out .. token.source;
            else
                out = out .. colors(token.source, "yellow");
            end
        elseif token.kind == TokenKind.String then
            out = out .. colors(token.source, "green")
        elseif token.kind == TokenKind.Number then
            out = out .. colors(token.source, "red")
        else
            out = out .. token.source;
        end

        currentPos = token.endPos + 1;
    end
    return out;
end`,logger:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- logger.lua
--
-- This Script provides a Logger for Prometheus.

local logger = {}
local config = require("config");
local colors = require("colors");

logger.LogLevel = {
	Error = 0,
	Warn = 1,
	Log = 2,
	Info = 2,
	Debug = 3,
}

logger.logLevel = logger.LogLevel.Log;

logger.debugCallback = function(...)
	print(colors(config.NameUpper .. ": " ..  ..., "grey"));
end;
function logger:debug(...)
	if self.logLevel >= self.LogLevel.Debug then
		self.debugCallback(...);
	end
end

logger.logCallback = function(...)
	print(colors(config.NameUpper .. ": ", "magenta") .. ...);
end;
function logger:log(...)
	if self.logLevel >= self.LogLevel.Log then
		self.logCallback(...);
	end
end

function logger:info(...)
	if self.logLevel >= self.LogLevel.Log then
		self.logCallback(...);
	end
end

logger.warnCallback = function(...)
	print(colors(config.NameUpper .. ": " .. ..., "yellow"));
end;
function logger:warn(...)
	if self.logLevel >= self.LogLevel.Warn then
		self.warnCallback(...);
	end
end

logger.errorCallback = function(...)
	print(colors(config.NameUpper .. ": " .. ..., "red"))
	error(...);
end;
function logger:error(...)
	self.errorCallback(...);
	error(config.NameUpper .. ": logger.errorCallback did not throw an Error!");
end


return logger;`,presets:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- presets.lua
--
-- This Script provides the predefined obfuscation presets for Prometheus

return {
	-- Minifies your code. Does not obfuscate it. No performance loss.
	["Minify"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {},
	},

	-- Weak obfuscation. Very readable, low performance loss.
	["Weak"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {
			{ Name = "Cff", Settings = {} },
			{
				Name = "ConstantArray",
				Settings = {
					Threshold = 1,
					StringsOnly = true
				},
			},
			{ Name = "WrapInFunction", Settings = {} },
		},
	},

	-- Standalone control-flow flattening for tests and custom pipelines.
	-- It is not recommended to use this preset for obfuscation.
	-- Use the Weak, Medium, or Strong for obfuscation instead.
	["Cff"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {
			{ Name = "Cff", Settings = {} },
		},
	},

	-- Standalone register VM for tests and custom pipelines.
	["Vmify"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {
			{ Name = "Vmify", Settings = {} },
		},
	},

	-- Medium obfuscation. Moderate obfuscation, moderate performance loss.
	["Medium"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {
			{ Name = "Vmify", Settings = {} },
			{ Name = "EncryptStrings", Settings = { HoistVmStrings = true } },
			{
				Name = "AntiTamper",
				Settings = {
					UseDebug = false,
				},
			},
			{
				Name = "ConstantArray",
				Settings = {
					Threshold = 1,
					StringsOnly = true,
					Shuffle = true,
					Rotate = true,
					LocalWrapperThreshold = 0,
				},
			},
			{ Name = "WrapInFunction", Settings = {} },
			{ Name = "Cff", Settings = { ExcludeVm = true } },
			{ Name = "NumbersToExpressions", Settings = {} },
		},
	},

	-- Strong obfuscation, high performance loss.
	["Strong"] = {
		LuaVersion = "Lua51",
		VarNamePrefix = "",
		NameGenerator = "MangledShuffled",
		PrettyPrint = false,
		Seed = 0,
		Steps = {
			{ Name = "Vmify", Settings = {} },
			{ Name = "EncryptStrings", Settings = {} },
			{
				Name = "AntiTamper",
				Settings = {
					UseDebug = false,
				},
			},
			{ Name = "Cff", Settings = {} },
			{
				Name = "ConstantArray",
				Settings = {
					Threshold = 1,
					StringsOnly = true,
					Shuffle = true,
					Rotate = true,
					LocalWrapperThreshold = 0
				},
			},
			{
				Name = "NumbersToExpressions",
				Settings = {
					NumberRepresentationMutation = true
				},
			},
			{ Name = "WrapInFunction", Settings = {} },
		},
	},
}
`,"prometheus.ast":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- ast.lua
--
-- This Script provides the Abstract Syntax Tree (AST) for Prometheus.

local Ast = {}

local AstKind = {
	-- Misc
	TopNode = "TopNode";
	Block = "Block";

	-- Statements
	ContinueStatement = "ContinueStatement";
	BreakStatement = "BreakStatement";
	DoStatement = "DoStatement";
	WhileStatement = "WhileStatement";
	ReturnStatement = "ReturnStatement";
	RepeatStatement = "RepeatStatement";
	ForInStatement = "ForInStatement";
	ForStatement = "ForStatement";
	IfStatement = "IfStatement";
	FunctionDeclaration = "FunctionDeclaration";
	LocalFunctionDeclaration = "LocalFunctionDeclaration";
	LocalVariableDeclaration = "LocalVariableDeclaration";
	FunctionCallStatement = "FunctionCallStatement";
	PassSelfFunctionCallStatement = "PassSelfFunctionCallStatement";
	AssignmentStatement = "AssignmentStatement";

	-- LuaU Compound Statements
	CompoundAddStatement = "CompoundAddStatement";
	CompoundSubStatement = "CompoundSubStatement";
	CompoundMulStatement = "CompoundMulStatement";
	CompoundDivStatement = "CompoundDivStatement";
	CompoundModStatement = "CompoundModStatement";
	CompoundPowStatement = "CompoundPowStatement";
	CompoundConcatStatement = "CompoundConcatStatement";

	-- Assignment Index
	AssignmentIndexing = "AssignmentIndexing";
	AssignmentVariable = "AssignmentVariable";
	AssignmentGlobalVariable = "AssignmentGlobalVariable";

	-- Expression Nodes
	BooleanExpression = "BooleanExpression";
	NumberExpression = "NumberExpression";
	StringExpression = "StringExpression";
	NilExpression = "NilExpression";
	VarargExpression = "VarargExpression";
	OrExpression = "OrExpression";
	AndExpression = "AndExpression";
	LessThanExpression = "LessThanExpression";
	GreaterThanExpression = "GreaterThanExpression";
	LessThanOrEqualsExpression = "LessThanOrEqualsExpression";
	GreaterThanOrEqualsExpression = "GreaterThanOrEqualsExpression";
	NotEqualsExpression = "NotEqualsExpression";
	EqualsExpression = "EqualsExpression";
	StrCatExpression = "StrCatExpression";
	AddExpression = "AddExpression";
	SubExpression = "SubExpression";
	MulExpression = "MulExpression";
	DivExpression = "DivExpression";
	ModExpression = "ModExpression";
	NotExpression = "NotExpression";
	LenExpression = "LenExpression";
	NegateExpression = "NegateExpression";
	PowExpression = "PowExpression";
	IndexExpression = "IndexExpression";
	FunctionCallExpression = "FunctionCallExpression";
	PassSelfFunctionCallExpression = "PassSelfFunctionCallExpression";
	VariableExpression = "VariableExpression";
	GlobalVariableExpression = "GlobalVariableExpression";
	FunctionLiteralExpression = "FunctionLiteralExpression";
	TableConstructorExpression = "TableConstructorExpression";

	-- Table Entry
	TableEntry = "TableEntry";
	KeyedTableEntry = "KeyedTableEntry";

	-- Misc
	NopStatement = "NopStatement";

	IfElseExpression = "IfElseExpression";
}

local astKindExpressionLookup = {
	[AstKind.BooleanExpression] = 0;
	[AstKind.NumberExpression] = 0;
	[AstKind.StringExpression] = 0;
	[AstKind.NilExpression] = 0;
	[AstKind.VarargExpression] = 0;
	[AstKind.OrExpression] = 12;
	[AstKind.AndExpression] = 11;
	[AstKind.LessThanExpression] = 10;
	[AstKind.GreaterThanExpression] = 10;
	[AstKind.LessThanOrEqualsExpression] = 10;
	[AstKind.GreaterThanOrEqualsExpression] = 10;
	[AstKind.NotEqualsExpression] = 10;
	[AstKind.EqualsExpression] = 10;
	[AstKind.StrCatExpression] = 9;
	[AstKind.AddExpression] = 8;
	[AstKind.SubExpression] = 8;
	[AstKind.MulExpression] = 7;
	[AstKind.DivExpression] = 7;
	[AstKind.ModExpression] = 7;
	[AstKind.NotExpression] = 5;
	[AstKind.LenExpression] = 5;
	[AstKind.NegateExpression] = 5;
	[AstKind.PowExpression] = 4;
	[AstKind.IndexExpression] = 1;
	[AstKind.AssignmentIndexing] = 1;
	[AstKind.FunctionCallExpression] = 2;
	[AstKind.PassSelfFunctionCallExpression] = 2;
	[AstKind.VariableExpression] = 0;
	[AstKind.GlobalVariableExpression] = 0;
	[AstKind.AssignmentGlobalVariable] = 0;
	[AstKind.AssignmentVariable] = 0;
	[AstKind.FunctionLiteralExpression] = 3;
	[AstKind.TableConstructorExpression] = 3;
}

Ast.AstKind = AstKind;

function Ast.astKindExpressionToNumber(kind)
	return astKindExpressionLookup[kind] or 100;
end

function Ast.ConstantNode(val)
	if type(val) == "nil" then
		return Ast.NilExpression();
	end

	if type(val) == "string" then
		return Ast.StringExpression(val);
	end

	if type(val) == "number" then
		return Ast.NumberExpression(val);
	end

	if type(val) == "boolean" then
		return Ast.BooleanExpression(val);
	end
end



function Ast.NopStatement()
	return {
		kind = AstKind.NopStatement;
	}
end

function Ast.IfElseExpression(condition, true_value, elseifs, false_value)
	return {
		kind = AstKind.IfElseExpression,
		condition = condition,
		true_value = true_value,
		elseifs = elseifs,
		false_value = false_value
	}
end

-- Create Ast Top Node
function Ast.TopNode(body)
	return {kind = AstKind.TopNode, body = body};
end

function Ast.TableEntry(value)
	return {
		kind = AstKind.TableEntry,
		value = value,

	}
end

function Ast.KeyedTableEntry(key, value)
	return {
		kind = AstKind.KeyedTableEntry,
		key = key,
		value = value,

	}
end

function Ast.TableConstructorExpression(entries)
	return {
		kind = AstKind.TableConstructorExpression,
		entries = entries,
	};
end

-- Create Statement Block
function Ast.Block(statements)
	return {kind = AstKind.Block, statements = statements};
end

function Ast.BreakStatement(loop)
	return {kind = AstKind.BreakStatement, loop = loop};
end

function Ast.ContinueStatement(loop)
	return {kind = AstKind.ContinueStatement, loop = loop};
end

function Ast.PassSelfFunctionCallStatement(base, passSelfFunctionName, args)
	return {
		kind = AstKind.PassSelfFunctionCallStatement,
		base = base,
		passSelfFunctionName = passSelfFunctionName,
		args = args,
	}
end

function Ast.AssignmentStatement(lhs, rhs)
	if(#lhs < 1) then
		print(debug.traceback());
		error("Something went wrong!");
	end
	return {
		kind = AstKind.AssignmentStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundAddStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundAddStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundSubStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundSubStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundMulStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundMulStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundDivStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundDivStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundPowStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundPowStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundModStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundModStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.CompoundConcatStatement(lhs, rhs)
	return {
		kind = AstKind.CompoundConcatStatement,
		lhs = lhs,
		rhs = rhs,
	}
end

function Ast.FunctionCallStatement(base, args)
	return {
		kind = AstKind.FunctionCallStatement,
		base = base,
		args = args,
	}
end

function Ast.ReturnStatement(args)
	return {
		kind = AstKind.ReturnStatement,
		args = args,
	}
end

function Ast.DoStatement(body)
	return {
		kind = AstKind.DoStatement,
		body = body,
	}
end

function Ast.WhileStatement(body, condition)
	return {kind = AstKind.WhileStatement, body = body, condition = condition};
end

function Ast.ForInStatement(symbols, expressions, body)
	return {kind = AstKind.ForInStatement, symbols = symbols, expressions = expressions, body = body};
end

function Ast.ForStatement(symbol, initialValue, finalValue, incrementBy, body)
	return {kind = AstKind.ForStatement, symbol = symbol, initialValue = initialValue,
		finalValue = finalValue, incrementBy = incrementBy, body = body};
end

function Ast.RepeatStatement(condition, body)
	return {kind = AstKind.RepeatStatement, condition = condition, body = body};
end

function Ast.IfStatement(condition, body, elseifs, elsebody)
	return {
		kind = AstKind.IfStatement,
		condition = condition,
		body = body,
		elseifs = elseifs,
		elsebody = elsebody,
	}
end

function Ast.FunctionDeclaration(target, indices, args, body)
	for i, arg in ipairs(args) do
		if arg.kind == "LocalSymbol" then args[i] = Ast.VariableExpression(arg); end
	end
	return {kind = AstKind.FunctionDeclaration, symbol = target.symbol, name = target.name,
		indices = indices, args = args, body = body,
		getName = function(self) return self.symbol and self.symbol.name or self.name end};
end

function Ast.LocalFunctionDeclaration(symbol, args, body)
	for i, arg in ipairs(args) do
		if arg.kind == "LocalSymbol" then args[i] = Ast.VariableExpression(arg); end
	end
	return {kind = AstKind.LocalFunctionDeclaration, symbol = symbol, args = args, body = body,
		getName = function(self) return self.symbol.name end};
end

function Ast.LocalVariableDeclaration(symbols, expressions)
	return {kind = AstKind.LocalVariableDeclaration, symbols = symbols, expressions = expressions or {}};
end

function Ast.VarargExpression()
	return {
		kind = AstKind.VarargExpression;
		isConstant = false,
	}
end

function Ast.BooleanExpression(value)
	return {
		kind = AstKind.BooleanExpression,
		isConstant = true,
		value = value,
	}
end

function Ast.NilExpression()
	return {
		kind = AstKind.NilExpression,
		isConstant = true,
		value = nil,
	}
end

function Ast.NumberExpression(value)
	return {
		kind = AstKind.NumberExpression,
		isConstant = true,
		value = value,
	}
end

function Ast.StringExpression(value)
	return {
		kind = AstKind.StringExpression,
		isConstant = true,
		value = value,
	}
end

function Ast.OrExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value or rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.OrExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.AndExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value and rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.AndExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.LessThanExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value < rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.LessThanExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.GreaterThanExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value > rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.GreaterThanExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.LessThanOrEqualsExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value <= rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.LessThanOrEqualsExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.GreaterThanOrEqualsExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value >= rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.GreaterThanOrEqualsExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.NotEqualsExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value ~= rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.NotEqualsExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.EqualsExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value == rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.EqualsExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.StrCatExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value .. rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.StrCatExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.AddExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value + rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.AddExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.SubExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value - rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.SubExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.MulExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value * rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.MulExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.DivExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant and rhs.value ~= 0) then
		local success, val = pcall(function() return lhs.value / rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.DivExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.ModExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value % rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.ModExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.NotExpression(rhs, simplify)
	if(simplify and rhs.isConstant) then
		local success, val = pcall(function() return not rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.NotExpression,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.NegateExpression(rhs, simplify)
	if(simplify and rhs.isConstant) then
		local success, val = pcall(function() return -rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.NegateExpression,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.LenExpression(rhs, simplify)
	if(simplify and rhs.isConstant) then
		local success, val = pcall(function() return #rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.LenExpression,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.PowExpression(lhs, rhs, simplify)
	if(simplify and rhs.isConstant and lhs.isConstant) then
		local success, val = pcall(function() return lhs.value ^ rhs.value end);
		if success then
			return Ast.ConstantNode(val);
		end
	end

	return {
		kind = AstKind.PowExpression,
		lhs = lhs,
		rhs = rhs,
		isConstant = false,
	}
end

function Ast.IndexExpression(base, index)
	return {
		kind = AstKind.IndexExpression,
		base = base,
		index = index,
		isConstant = false,
	}
end

function Ast.AssignmentIndexing(base, index)
	return {
		kind = AstKind.AssignmentIndexing,
		base = base,
		index = index,
		isConstant = false,
	}
end

function Ast.PassSelfFunctionCallExpression(base, passSelfFunctionName, args)
	return {
		kind = AstKind.PassSelfFunctionCallExpression,
		base = base,
		passSelfFunctionName = passSelfFunctionName,
		args = args,

	}
end

function Ast.FunctionCallExpression(base, args)
	return {
		kind = AstKind.FunctionCallExpression,
		base = base,
		args = args,
	}
end

-- A symbol identifies a binding, independently of its name or lexical owner.
local nextSymbol = 0;
function Ast.LocalSymbol(name)
	nextSymbol = nextSymbol + 1;
	return {kind = "LocalSymbol", name = name or ("__prometheus_local_" .. nextSymbol)};
end

local function localReference(kind, symbol)
	assert(symbol and symbol.kind == "LocalSymbol", "Local references require a LocalSymbol");
	return {kind = kind, symbol = symbol, getName = function(self) return self.symbol.name end};
end

function Ast.GlobalVariableExpression(name)
	return {kind = AstKind.GlobalVariableExpression, name = name};
end

function Ast.AssignmentGlobalVariable(name)
	return {kind = AstKind.AssignmentGlobalVariable, name = name};
end

function Ast.VariableExpression(symbol)
	return localReference(AstKind.VariableExpression, symbol);
end

function Ast.AssignmentVariable(symbol)
	return localReference(AstKind.AssignmentVariable, symbol);
end

Ast.LocalVariableExpression = Ast.VariableExpression;
Ast.AssignmentLocalVariable = Ast.AssignmentVariable;

function Ast.FunctionLiteralExpression(args, body)
	for i, arg in ipairs(args) do
		if arg.kind == "LocalSymbol" then args[i] = Ast.VariableExpression(arg); end
	end
	return {
		kind = AstKind.FunctionLiteralExpression,
		args = args,
		body = body,
	}
end



return Ast;
`,"prometheus.bindinganalysis":`-- Derive lexical metadata from declarations and uses. Symbols are binding
-- identities; scope records and register slots are private lowering metadata.
local Ast = require('prometheus.ast')
local K = Ast.AstKind

local binary = {}
for _, name in ipairs({'Or', 'And', 'LessThan', 'GreaterThan', 'LessThanOrEquals',
    'GreaterThanOrEquals', 'NotEquals', 'Equals', 'StrCat', 'Add', 'Sub', 'Mul',
    'Div', 'Mod', 'Pow'}) do binary[K[name .. 'Expression']] = true end
local compound = {}
for _, name in ipairs({'Add', 'Sub', 'Mul', 'Div', 'Mod', 'Pow', 'Concat'}) do
    compound[K['Compound' .. name .. 'Statement']] = true
end

return function(ast)
    assert(ast.kind == K.TopNode, 'Binding analysis expects a TopNode')
    ast.bindingAnalysis = nil
    local global = {isGlobal = true}
    ast.globalScope = global
    local analysis = {owners = {}, captured = {}, declarations = {}, references = {}, reads = {}, writes = {}}
    local blocks, active, loops = {}, {}, {}
    local expression, statement, block, functionBody

    local function initialize(scope, parent, owner)
        scope.parentScope, scope.level = parent, parent and parent.level + 1 or 0
        scope.children, scope.referenceCounts, scope.variablesFromHigherScopes = {}, {}, {}
        scope.variables, scope.variablesLookup, scope.symbols = {}, {}, {}
        if parent then parent.children[#parent.children + 1] = scope end
        analysis.owners[scope] = owner or scope
    end
    initialize(global)

    local function bind(symbol, node, scope, declared)
        assert(symbol and symbol.kind == 'LocalSymbol', 'Declaration requires a local symbol')
        assert(symbol.name == nil or type(symbol.name) == 'string', 'Local symbol name must be a string')
        assert(not analysis.declarations[symbol], 'Local symbol has multiple declarations: ' .. tostring(symbol.name))
        analysis.declarations[symbol] = node
        local id = #scope.variables + 1
        local name = symbol.name or ('__prometheus_binding_' .. id)
        symbol.scope, symbol.id, symbol.name = scope, id, name
        scope.variables[id], scope.symbols[id], scope.variablesLookup[name] = name, symbol, id
        active[symbol] = true
        declared[#declared + 1] = symbol
        return id
    end

    local function reference(node, scope, owner, readWrite)
        local target, id
        if node.kind == K.GlobalVariableExpression or node.kind == K.AssignmentGlobalVariable
            or (node.kind == K.FunctionDeclaration and not node.symbol) then
            assert(type(node.name) == 'string', 'Global reference requires a name')
            target, id = global, global.variablesLookup[node.name]
            if not id then
                id = #global.variables + 1
                global.variables[id], global.variablesLookup[node.name] = node.name, id
            end
        else
            local symbol = node.symbol
            assert(symbol and active[symbol], 'Local binding is not accessible at this point: ' .. tostring(symbol and symbol.name))
            target, id = symbol.scope, symbol.id
            local refs = analysis.references[symbol] or {}
            refs[#refs + 1], analysis.references[symbol] = node, refs
            local writes = node.kind == K.AssignmentVariable
                or (node.kind == K.FunctionDeclaration and #node.indices == 0)
            local uses = writes and analysis.writes or analysis.reads
            uses[symbol] = uses[symbol] or {}
            uses[symbol][#uses[symbol] + 1] = node
            if writes and readWrite then
                analysis.reads[symbol] = analysis.reads[symbol] or {}
                local reads = analysis.reads[symbol]
                reads[#reads + 1] = node
            end
            if analysis.owners[target] ~= owner then analysis.captured[symbol] = true end
        end
        node.scope, node.id = target, id
        target.referenceCounts[id] = (target.referenceCounts[id] or 0) + 1
        local current = scope
        while current and current ~= target do
            local refs = current.variablesFromHigherScopes[target] or {}
            current.variablesFromHigherScopes[target] = refs
            refs[id] = (refs[id] or 0) + 1
            current = current.parentScope
        end
        assert(current == target, 'Local binding owner is not an enclosing scope')
    end

    local function expressions(list, scope, owner)
        for _, node in ipairs(list or {}) do expression(node, scope, owner) end
    end

    function expression(node, scope, owner, readWrite)
        local kind = node.kind
        if kind == K.VariableExpression or kind == K.AssignmentVariable
            or kind == K.GlobalVariableExpression or kind == K.AssignmentGlobalVariable then
            reference(node, scope, owner, readWrite)
        elseif binary[kind] then
            expression(node.lhs, scope, owner); expression(node.rhs, scope, owner)
        elseif kind == K.NotExpression or kind == K.NegateExpression or kind == K.LenExpression then
            expression(node.rhs, scope, owner)
        elseif kind == K.IndexExpression or kind == K.AssignmentIndexing then
            expression(node.base, scope, owner); expression(node.index, scope, owner)
        elseif kind == K.FunctionCallExpression or kind == K.PassSelfFunctionCallExpression then
            expression(node.base, scope, owner); expressions(node.args, scope, owner)
        elseif kind == K.FunctionLiteralExpression then
            functionBody(node, scope)
        elseif kind == K.TableConstructorExpression then
            for _, entry in ipairs(node.entries) do
                if entry.kind == K.KeyedTableEntry then expression(entry.key, scope, owner) end
                expression(entry.value, scope, owner)
            end
        elseif kind == K.IfElseExpression then
            expression(node.condition, scope, owner); expression(node.true_value, scope, owner)
            for _, branch in ipairs(node.elseifs) do
                expression(branch.condition, scope, owner); expression(branch.value, scope, owner)
            end
            expression(node.false_value, scope, owner)
        else
            assert(kind == K.BooleanExpression or kind == K.NumberExpression or kind == K.StringExpression
                or kind == K.NilExpression or kind == K.VarargExpression, 'Unknown expression kind: ' .. tostring(kind))
        end
    end

    function functionBody(node, parent)
        local savedLoops = loops
        loops = {}
        block(node.body, parent, nil, function(scope, declared)
            for _, arg in ipairs(node.args or {}) do
                if arg.kind ~= K.VarargExpression then
                    arg.id = bind(arg.symbol, arg, scope, declared)
                    arg.scope = scope
                end
            end
        end)
        loops = savedLoops
    end

    function block(node, parent, owner, before, after)
        assert(node and node.kind == K.Block, 'Expected a block')
        assert(not blocks[node], 'A block occurs multiple times in the AST')
        blocks[node] = true
        local scope = {isGlobal = false}
        node.scope = scope
        initialize(scope, parent, owner)
        owner = owner or scope
        local declared = {}
        if before then before(scope, declared) end
        for _, child in ipairs(node.statements) do statement(child, scope, owner, declared) end
        if after then after(scope, owner) end
        for _, symbol in ipairs(declared) do active[symbol] = nil end
    end

    function statement(node, scope, owner, declared)
        local kind = node.kind
        if kind == K.LocalVariableDeclaration then
            expressions(node.expressions, scope, owner)
            node.scope, node.ids = scope, {}
            for i, symbol in ipairs(node.symbols) do node.ids[i] = bind(symbol, node, scope, declared) end
        elseif kind == K.LocalFunctionDeclaration then
            node.id, node.scope = bind(node.symbol, node, scope, declared), scope
            functionBody(node, scope)
        elseif kind == K.FunctionDeclaration then
            reference(node, scope, owner)
            functionBody(node, scope)
        elseif kind == K.AssignmentStatement then
            expressions(node.lhs, scope, owner); expressions(node.rhs, scope, owner)
        elseif compound[kind] then
            expression(node.lhs, scope, owner, true); expression(node.rhs, scope, owner)
        elseif kind == K.ReturnStatement then expressions(node.args, scope, owner)
        elseif kind == K.FunctionCallStatement or kind == K.PassSelfFunctionCallStatement then
            expression(node.base, scope, owner); expressions(node.args, scope, owner)
        elseif kind == K.DoStatement then block(node.body, scope, owner)
        elseif kind == K.IfStatement then
            expression(node.condition, scope, owner); block(node.body, scope, owner)
            for _, branch in ipairs(node.elseifs) do
                expression(branch.condition, scope, owner); block(branch.body, scope, owner)
            end
            if node.elsebody then block(node.elsebody, scope, owner) end
        elseif kind == K.WhileStatement or kind == K.RepeatStatement
            or kind == K.ForStatement or kind == K.ForInStatement then
            node.parentScope = scope
            loops[#loops + 1] = node
            if kind == K.WhileStatement then expression(node.condition, scope, owner)
            elseif kind == K.ForStatement then
                expression(node.initialValue, scope, owner); expression(node.finalValue, scope, owner)
                expression(node.incrementBy, scope, owner)
            elseif kind == K.ForInStatement then expressions(node.expressions, scope, owner) end
            block(node.body, scope, owner, function(inner, locals)
                if kind == K.ForStatement then
                    node.scope, node.id = inner, bind(node.symbol, node, inner, locals)
                elseif kind == K.ForInStatement then
                    node.scope, node.ids = inner, {}
                    for i, symbol in ipairs(node.symbols) do node.ids[i] = bind(symbol, node, inner, locals) end
                end
            end, function(inner)
                if kind == K.RepeatStatement then expression(node.condition, inner, owner) end
            end)
            loops[#loops] = nil
        elseif kind == K.BreakStatement or kind == K.ContinueStatement then
            assert(#loops > 0, 'Loop control outside a loop')
            assert(not node.loop or node.loop == loops[#loops], 'Loop control targets a non-enclosing loop')
            node.loop, node.scope = loops[#loops], scope
        else assert(kind == K.NopStatement, 'Unknown statement kind: ' .. tostring(kind)) end
    end

    functionBody(ast, global)
    ast.bindingAnalysis = analysis
    return analysis
end
`,"prometheus.cff.block":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- block.lua
--
-- Block management for the compiler
local util = require("prometheus.util");
local Source = require("prometheus.source");

local lookupify = util.lookupify;

return function(Compiler)
    function Compiler:createBlock()
        local id;
        repeat
            id = math.random(0, 2^24)
        until not self.usedBlockIds[id];
        self.usedBlockIds[id] = true;
        local block = {
            id = id;
            statements = {};
            advanceToNextBlock = true;
        };
        table.insert(self.blocks, block);
        return block;
    end

    function Compiler:setActiveBlock(block)
        self.activeBlock = block;
    end

    function Compiler:addStatement(statement, writes, reads, usesUpvals, isCleanup)
        if(self.activeBlock.advanceToNextBlock) then
            Source.fill(statement, self.currentOrigin);
            table.insert(self.activeBlock.statements, {
                statement = statement,
                writes = lookupify(writes),
                reads = lookupify(reads),
                usesUpvals = usesUpvals or false,
                isCleanup = isCleanup or false,
            });
        end
    end
end

`,"prometheus.cff.compile_core":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- compile_core.lua
-- This Script contains the core compilation functions: compileTopNode, compileFunction, compileBlock,
-- compileStatement, and compileExpression

local compileTop = require("prometheus.cff.compile_top");
local statementHandlers = require("prometheus.cff.statements");
local expressionHandlers = require("prometheus.cff.expressions");
local Ast = require("prometheus.ast");
local logger = require("logger");

return function(Compiler)
    compileTop(Compiler);

    function Compiler:compileStatement(statement, funcDepth)
        local handler = statementHandlers[statement.kind];
        if handler then
            handler(self, statement, funcDepth);
            return;
        end
        logger:error(string.format("%s is not a compileable statement!", statement.kind));
    end

    function Compiler:compileExpression(expression, funcDepth, numReturns)
        if self.nativeExpressions and self.nativeExpressions[expression] then
            return self:compileNativeExpression(expression, funcDepth, numReturns);
        end
        local handler = expressionHandlers[expression.kind];
        if handler then
            local kind = expression.kind;
            if expression.isParenthesizedExpression and
                (kind == Ast.AstKind.FunctionCallExpression or kind == Ast.AstKind.PassSelfFunctionCallExpression or kind == Ast.AstKind.VarargExpression) and
                (numReturns == self.RETURN_ALL or numReturns > 1) then
                -- Parentheses collapse multiple values to one, even when it is nil.
                local regs = handler(self, expression, funcDepth, 1);
                if numReturns == self.RETURN_ALL then
                    local packed = self:allocRegister(false);
                    self:addStatement(self:setRegister(packed, self:pack({self:register(regs[1])})), {packed}, {regs[1]}, false);
                    self:freeRegister(regs[1], false);
                    return {packed};
                end
                for i = 2, numReturns do
                    regs[i] = self:allocRegister(false);
                    self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
                end
                return regs;
            end
            return handler(self, expression, funcDepth, numReturns);
        end
        logger:error(string.format("%s is not an compliable expression!", expression.kind));
    end

    -- Each handler emits operations for its input node. Nested compilation
    -- temporarily selects the child's origin and restores the enclosing one.
    for _, method in ipairs({'compileStatement', 'compileExpression'}) do
        local compile = Compiler[method]
        Compiler[method] = function(self, node, ...)
            local previous = self.currentOrigin
            self.currentOrigin = node.sourceSpan or previous
            local result = compile(self, node, ...)
            self.currentOrigin = previous
            return result
        end
    end
end
`,"prometheus.cff.compile_top":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- compile_top.lua
--
-- This Script contains the compilation of the top node, function, and block.

local Ast = require("prometheus.ast");
local util = require("prometheus.util");
local visitast = require("prometheus.visitast");

local lookupify = util.lookupify;
local AstKind = Ast.AstKind;

return function(Compiler)
    function Compiler:compileTopNode(node)
        if self.nativeExpressions then self:prepareNativeExpressions(); end
        local startBlock = self:createBlock();
        self.startBlockId = startBlock.id;
        self:setActiveBlock(startBlock);

        local varAccessLookup = lookupify{
            AstKind.AssignmentVariable,
            AstKind.AssignmentGlobalVariable,
            AstKind.VariableExpression,
            AstKind.GlobalVariableExpression,
            AstKind.FunctionDeclaration,
            AstKind.LocalFunctionDeclaration,
        }

        local functionLookup = lookupify{
            AstKind.FunctionDeclaration,
            AstKind.LocalFunctionDeclaration,
            AstKind.FunctionLiteralExpression,
            AstKind.TopNode,
        }
        visitast(node, function(node, data)
            if node.kind == AstKind.Block then
                node.scope.__depth = data.functionData.depth;
            end

            if varAccessLookup[node.kind] then
                if not node.scope.isGlobal then
                    if node.scope.__depth < data.functionData.depth then
                        if not self:isUpvalue(node.scope, node.id) then
                            self:makeUpvalue(node.scope, node.id);
                        end
                    end
                end
            end
        end, nil, nil)

        self.varargReg = self:allocRegister(true);
        self:addStatement(self:setRegister(self.varargReg, Ast.VariableExpression(self.argsVar)), {self.varargReg}, {}, false);

        self:compileBlock(node.body, 0);
        if(self.activeBlock.advanceToNextBlock) then
            self:addStatement(self:setPos(nil), {self.POS_REGISTER}, {}, false);
            self:addStatement(self:setReturn(self:pack({})), {self.RETURN_REGISTER}, {}, false)
            self.activeBlock.advanceToNextBlock = false;
        end

        self:resetRegisters();
    end

    function Compiler:compileFunction(node, funcDepth)
        funcDepth = funcDepth + 1;
        local oldActiveBlock = self.activeBlock;

        local upperVarargReg = self.varargReg;
        self.varargReg = nil;

        local upvalueExpressions = {};
        local upvalueIds = {};
        local usedRegs = {};

        local oldGetUpvalueId = self.getUpvalueId;
        self.getUpvalueId = function(self, scope, id)
            if(not upvalueIds[scope]) then
                upvalueIds[scope] = {};
            end
            if(upvalueIds[scope][id]) then
                return upvalueIds[scope][id];
            end
            local scopeFuncDepth = self.scopeFunctionDepths[scope];
            local expression;
            if(scopeFuncDepth == funcDepth) then
                expression = Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {});
            elseif(scopeFuncDepth == funcDepth - 1) then
                local varReg = self:getVarRegister(scope, id, scopeFuncDepth, nil);
                expression = self:register(varReg);
                table.insert(usedRegs, varReg);
            else
                local higherId = oldGetUpvalueId(self, scope, id);
                expression = Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(higherId));
            end
            table.insert(upvalueExpressions, Ast.TableEntry(expression));
            local uid = #upvalueExpressions;
            upvalueIds[scope][id] = uid;
            return uid;
        end

        local block = self:createBlock();
        self:setActiveBlock(block);
        self:pushRegisterUsageInfo();
        for i, arg in ipairs(node.args) do
            if(arg.kind == AstKind.VariableExpression or arg.kind == AstKind.GlobalVariableExpression) then
                if(self:isUpvalue(arg.scope, arg.id)) then
                    local argReg = self:getVarRegister(arg.scope, arg.id, funcDepth, nil);
                    self:addStatement(self:setRegister(argReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {})), {argReg}, {}, false);
                    self:addStatement(self:setUpvalueMember(self:register(argReg), Ast.IndexExpression(Ast.VariableExpression(self.argsVar), Ast.NumberExpression(i))), {}, {argReg}, true);
                else
                    local argReg = self:getVarRegister(arg.scope, arg.id, funcDepth, nil);
                    self:addStatement(self:setRegister(argReg, Ast.IndexExpression(Ast.VariableExpression(self.argsVar), Ast.NumberExpression(i))), {argReg}, {}, false);
                end
            else
                self.varargReg = self:allocRegister(true);
                self:addStatement(self:setRegister(self.varargReg, self:pack({
                    Ast.FunctionCallExpression(Ast.VariableExpression(self.selectVar), {
                        Ast.NumberExpression(i);
                        Ast.FunctionCallExpression(self:unpack(), {
                            Ast.VariableExpression(self.argsVar),
                        });
                    }),
                })), {self.varargReg}, {}, false);
            end
        end

        self:compileBlock(node.body, funcDepth);
        if(self.activeBlock.advanceToNextBlock) then
            self:addStatement(self:setPos(nil), {self.POS_REGISTER}, {}, false);
            self:addStatement(self:setReturn(self:pack({})), {self.RETURN_REGISTER}, {}, false);
            self.activeBlock.advanceToNextBlock = false;
        end

        if(self.varargReg) then
            self:freeRegister(self.varargReg, true);
        end
        self.varargReg = upperVarargReg;
        self.getUpvalueId = oldGetUpvalueId;

        self:popRegisterUsageInfo();
        self:setActiveBlock(oldActiveBlock);
        local retReg = self:allocRegister(false);

        local isVarargFunction = #node.args > 0 and node.args[#node.args].kind == AstKind.VarargExpression;

        local retrieveExpression
        if isVarargFunction then
            retrieveExpression = Ast.FunctionCallExpression(Ast.VariableExpression(self.createVarargClosureVar), {
                Ast.NumberExpression(block.id),
                Ast.TableConstructorExpression(upvalueExpressions),
                self:env()
            });
        else
            local var = self:getCreateClosureVar(#node.args + math.random(0, 5));
            retrieveExpression = Ast.FunctionCallExpression(Ast.VariableExpression(var), {
                Ast.NumberExpression(block.id),
                Ast.TableConstructorExpression(upvalueExpressions),
                self:env()
            });
        end

        self:addStatement(self:setRegister(retReg, retrieveExpression), {retReg}, usedRegs, false);
        return retReg;
    end

    function Compiler:compileBlock(block, funcDepth)
        for i, stat in ipairs(block.statements) do
            self:compileStatement(stat, funcDepth);
        end
        for id, name in ipairs(block.scope.variables) do
            local varReg = self:getVarRegister(block.scope, id, funcDepth, nil);
            if self:isUpvalue(block.scope, id) then
                self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.freeUpvalueFunc), {
                    self:register(varReg)
                })), {varReg}, {varReg}, false);
            else
                self:addStatement(self:setRegister(varReg, Ast.NilExpression()), {varReg}, {}, false);
            end
            self:freeRegister(varReg, true);
        end
    end
end

`,"prometheus.cff.compiler":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- compiler.lua
--
-- This Script is the main compiler module.

local Ast = require("prometheus.ast");
local analyzeBindings = require("prometheus.bindinganalysis");
local util = require("prometheus.util");
local Source = require("prometheus.source");

local lookupify = util.lookupify;
local AstKind = Ast.AstKind;

local unpack = unpack or table.unpack;

local blockModule = require("prometheus.cff.block");
local registerModule = require("prometheus.cff.register");
local upvalueModule = require("prometheus.cff.upvalue");
local emitModule = require("prometheus.cff.emit");
local compileCoreModule = require("prometheus.cff.compile_core");

local Compiler = {};

function Compiler:new()
    local compiler = {
        blocks = {};
        registers = {};
        activeBlock = nil;
        registersForVar = {};
        usedRegisters = 0;
        maxUsedRegister = 0;
        registerVars = {};

        VAR_REGISTER = newproxy(false);
        RETURN_ALL = newproxy(false);
        POS_REGISTER = newproxy(false);
        RETURN_REGISTER = newproxy(false);
        UPVALUE = newproxy(false);

        BIN_OPS = lookupify{
            AstKind.LessThanExpression,
            AstKind.GreaterThanExpression,
            AstKind.LessThanOrEqualsExpression,
            AstKind.GreaterThanOrEqualsExpression,
            AstKind.NotEqualsExpression,
            AstKind.EqualsExpression,
            AstKind.StrCatExpression,
            AstKind.AddExpression,
            AstKind.SubExpression,
            AstKind.MulExpression,
            AstKind.DivExpression,
            AstKind.ModExpression,
            AstKind.PowExpression,
        };
    };

    setmetatable(compiler, self);
    self.__index = self;

    return compiler;
end

blockModule(Compiler);
registerModule(Compiler);
upvalueModule(Compiler);
emitModule(Compiler);
compileCoreModule(Compiler);
require("prometheus.cff.native")(Compiler);

function Compiler:pushRegisterUsageInfo()
    table.insert(self.registerUsageStack, {
        usedRegisters = self.usedRegisters;
        registers = self.registers;
    });
    self.usedRegisters = 0;
    self.registers = {};
end

function Compiler:popRegisterUsageInfo()
    local info = table.remove(self.registerUsageStack);
    self.usedRegisters = info.usedRegisters;
    self.registers = info.registers;
end

function Compiler:compile(ast)
    self.currentOrigin = nil;
    analyzeBindings(ast);
    self.blocks = {};
    self.registers = {};
    self.activeBlock = nil;
    self.registersForVar = {};
    self.scopeFunctionDepths = {};
    self.maxUsedRegister = 0;
    self.usedRegisters = 0;
    self.registerVars = {};
    self.usedBlockIds = {};

    self.upvalVars = {};
    self.registerUsageStack = {};

    self.upvalsProxyLenReturn = math.random(-2^22, 2^22);

    local getfenvVar, setfenvVar = "getfenv", "setfenv";
    local tableVar, unpackVar, envVar = "table", "unpack", "_ENV";
    local newproxyVar, setmetatableVar, getmetatableVar = "newproxy", "setmetatable", "getmetatable";
    local selectVar, tonumberVar, errorVar = "select", "tonumber", "error";
    self.envVar = Ast.LocalSymbol();
    self.getfenvVar = Ast.LocalSymbol();
    self.setfenvVar = Ast.LocalSymbol();
    self.callFunctionVar = Ast.LocalSymbol();
    self.containerFuncVar = Ast.LocalSymbol();
    self.unpackVar = Ast.LocalSymbol();
    self.packVar = Ast.LocalSymbol();
    self.unpackPackedVar = Ast.LocalSymbol();
    self.newproxyVar = Ast.LocalSymbol();
    self.setmetatableVar = Ast.LocalSymbol();
    self.getmetatableVar = Ast.LocalSymbol();
    self.selectVar = Ast.LocalSymbol();
    self.tonumberVar = Ast.LocalSymbol();
    self.errorVar = Ast.LocalSymbol();

    local argVar = Ast.LocalSymbol();


    self.posVar = Ast.LocalSymbol();
    self.argsVar = Ast.LocalSymbol();
    self.currentUpvaluesVar = Ast.LocalSymbol();
    self.detectGcCollectVar = Ast.LocalSymbol();
    self.currentEnvVar = Ast.LocalSymbol();
    self.returnVar = Ast.LocalSymbol();

    self.upvaluesTable = Ast.LocalSymbol();
    self.upvaluesReferenceCountsTable = Ast.LocalSymbol();
    self.allocUpvalFunction = Ast.LocalSymbol();
    self.currentUpvalId = Ast.LocalSymbol();

    self.upvaluesProxyFunctionVar = Ast.LocalSymbol();
    self.upvaluesGcFunctionVar = Ast.LocalSymbol();
    self.freeUpvalueFunc = Ast.LocalSymbol();

    self.createClosureVars = {};
    self.createVarargClosureVar = Ast.LocalSymbol();

    local createClosurePosArg = Ast.LocalSymbol();
    local createClosureUpvalsArg = Ast.LocalSymbol();
    local createClosureEnvArg = Ast.LocalSymbol();
    local createClosureProxyObject = Ast.LocalSymbol();
    local createClosureFuncVar = Ast.LocalSymbol();

    local upvalEntries = {};
    local upvalueIds = {};
    self.getUpvalueId = function(self, scope, id)
        local expression;
        local scopeFuncDepth = self.scopeFunctionDepths[scope];
        if(scopeFuncDepth == 0) then
            if upvalueIds[id] then
                return upvalueIds[id];
            end
            expression = Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {});
        else
            require("logger"):error("Unresolved Upvalue, this error should not occur!");
        end
        table.insert(upvalEntries, Ast.TableEntry(expression));
        local uid = #upvalEntries;
        upvalueIds[id] = uid;
        return uid;
    end


    self:compileTopNode(ast);

    -- VM value lists carry an explicit count: table length loses trailing nils.


    local unpackValuesVar = Ast.LocalSymbol();

    -- Keep query handling shared: a per-call closure would capture the frame's
    -- environment and delay its collection when another Cff pass wraps it.
    -- Ordinary functions receive exactly their original arguments via a tail call.

    local callFuncVar, callEnvVar = Ast.LocalSymbol(), Ast.LocalSymbol();

    local levelVar = Ast.LocalSymbol();

    local functionNodeAssignments = {
        {
            var = Ast.AssignmentVariable(self.callFunctionVar),
            val = Ast.FunctionLiteralExpression({
                Ast.VariableExpression(callFuncVar),
                Ast.VariableExpression(callEnvVar),
                Ast.VarargExpression(),
            }, Ast.Block({
                Ast.IfStatement(Ast.AndExpression(
                    Ast.VariableExpression(self.getfenvVar),
                    Ast.EqualsExpression(Ast.VariableExpression(callFuncVar), Ast.VariableExpression(self.getfenvVar))
                ), Ast.Block({
                    Ast.LocalVariableDeclaration({levelVar}, {Ast.VarargExpression()}),
                    Ast.IfStatement(Ast.OrExpression(
                        Ast.EqualsExpression(Ast.VariableExpression(levelVar), Ast.NilExpression()),
                        Ast.EqualsExpression(Ast.VariableExpression(levelVar), Ast.NumberExpression(1))
                    ), Ast.Block({Ast.ReturnStatement{Ast.VariableExpression(callEnvVar)}}), {}),
                }), {}),
                Ast.ReturnStatement{Ast.FunctionCallExpression(Ast.VariableExpression(callFuncVar), {Ast.VarargExpression()})},
            })),
        },
        {
            var = Ast.AssignmentVariable(self.packVar),
            val = Ast.FunctionLiteralExpression({Ast.VarargExpression()}, Ast.Block({
                Ast.ReturnStatement{Ast.TableConstructorExpression({
                    Ast.KeyedTableEntry(Ast.StringExpression("n"), Ast.FunctionCallExpression(
                        Ast.VariableExpression(self.selectVar),
                        {Ast.StringExpression("#"), Ast.VarargExpression()})),
                    Ast.TableEntry(Ast.VarargExpression()),
                })},
            })),
        }, {
            var = Ast.AssignmentVariable(self.unpackPackedVar),
            val = Ast.FunctionLiteralExpression({Ast.VariableExpression(unpackValuesVar)}, Ast.Block({
                Ast.ReturnStatement{Ast.FunctionCallExpression(Ast.VariableExpression(self.unpackVar), {
                    Ast.VariableExpression(unpackValuesVar),
                    Ast.NumberExpression(1),
                    Ast.IndexExpression(Ast.VariableExpression(unpackValuesVar), Ast.StringExpression("n")),
                })},
            })),
        },
        {
            var = Ast.AssignmentVariable(self.containerFuncVar),
            val = Ast.FunctionLiteralExpression({
                Ast.VariableExpression(self.posVar),
                Ast.VariableExpression(self.argsVar),
                Ast.VariableExpression(self.currentUpvaluesVar),
                Ast.VariableExpression(self.detectGcCollectVar),
                Ast.VariableExpression(self.currentEnvVar)
            }, self:emitContainerFuncBody());
        }, {
            var = Ast.AssignmentVariable(self.createVarargClosureVar),
            val = Ast.FunctionLiteralExpression({
                    Ast.VariableExpression(createClosurePosArg),
                    Ast.VariableExpression(createClosureUpvalsArg),
                    Ast.VariableExpression(createClosureEnvArg),
                },
                Ast.Block({
                    Ast.LocalVariableDeclaration({
                        createClosureProxyObject
                    }, {
                        Ast.FunctionCallExpression(Ast.VariableExpression(self.upvaluesProxyFunctionVar), {
                            Ast.VariableExpression(createClosureUpvalsArg)
                        })
                    }),
                    Ast.LocalVariableDeclaration({createClosureFuncVar},{
                        Ast.FunctionLiteralExpression({
                            Ast.VarargExpression();
                        },
                        Ast.Block({
                            Ast.ReturnStatement{
                                Ast.FunctionCallExpression(Ast.VariableExpression(self.containerFuncVar), {
                                    Ast.VariableExpression(createClosurePosArg),
                                    self:pack({Ast.VarargExpression()}),
                                    Ast.VariableExpression(createClosureUpvalsArg),
                                    Ast.VariableExpression(createClosureProxyObject),
                                    self:closureEnvironment(createClosureEnvArg)
                                })
                            }
                        })
                        );
                    });
                    self:inheritClosureEnvironment(createClosureFuncVar, createClosureEnvArg);
                    Ast.ReturnStatement{Ast.VariableExpression(createClosureFuncVar)};
                })
            );
        }, {
            var = Ast.AssignmentVariable(self.upvaluesTable),
            val = Ast.TableConstructorExpression({}),
        }, {
            var = Ast.AssignmentVariable(self.upvaluesReferenceCountsTable),
            val = Ast.TableConstructorExpression({}),
        }, {
            var = Ast.AssignmentVariable(self.allocUpvalFunction),
            val = self:createAllocUpvalFunction(),
        }, {
            var = Ast.AssignmentVariable(self.currentUpvalId),
            val = Ast.NumberExpression(0),
        }, {
            var = Ast.AssignmentVariable(self.upvaluesProxyFunctionVar),
            val = self:createUpvaluesProxyFunc(),
        }, {
            var = Ast.AssignmentVariable(self.upvaluesGcFunctionVar),
            val = self:createUpvaluesGcFunc(),
        }, {
            var = Ast.AssignmentVariable(self.freeUpvalueFunc),
            val = self:createFreeUpvalueFunc(),
        },
    }

    local tbl = {
        Ast.VariableExpression(self.callFunctionVar),
        Ast.VariableExpression(self.packVar),
        Ast.VariableExpression(self.unpackPackedVar),
        Ast.VariableExpression(self.containerFuncVar),
        Ast.VariableExpression(self.createVarargClosureVar),
        Ast.VariableExpression(self.upvaluesTable),
        Ast.VariableExpression(self.upvaluesReferenceCountsTable),
        Ast.VariableExpression(self.allocUpvalFunction),
        Ast.VariableExpression(self.currentUpvalId),
        Ast.VariableExpression(self.upvaluesProxyFunctionVar),
        Ast.VariableExpression(self.upvaluesGcFunctionVar),
        Ast.VariableExpression(self.freeUpvalueFunc),
    };
    for i, entry in pairs(self.createClosureVars) do
        table.insert(functionNodeAssignments, entry);
        table.insert(tbl, Ast.VariableExpression(entry.symbol));
    end

    util.shuffle(functionNodeAssignments);
    local assignmentStatLhs, assignmentStatRhs = {}, {};
    for i, v in ipairs(functionNodeAssignments) do
        assignmentStatLhs[i] = v.var;
        assignmentStatRhs[i] = v.val;
    end


    -- NEW: Position Shuffler
    local ids = util.shuffle({1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11});

    local items = {
        Ast.VariableExpression(self.envVar),
        Ast.VariableExpression(self.unpackVar),
        Ast.VariableExpression(self.newproxyVar),
        Ast.VariableExpression(self.setmetatableVar),
        Ast.VariableExpression(self.getmetatableVar),
        Ast.VariableExpression(self.selectVar),
        Ast.VariableExpression(argVar),
        Ast.VariableExpression(self.tonumberVar),
        Ast.VariableExpression(self.errorVar),
        Ast.VariableExpression(self.getfenvVar),
        Ast.VariableExpression(self.setfenvVar),
    }

    local astItems = {
        Ast.OrExpression(Ast.AndExpression(Ast.GlobalVariableExpression(getfenvVar), Ast.FunctionCallExpression(Ast.GlobalVariableExpression(getfenvVar), {})), Ast.GlobalVariableExpression(envVar));
        Ast.OrExpression(Ast.GlobalVariableExpression(unpackVar), Ast.IndexExpression(Ast.GlobalVariableExpression(tableVar), Ast.StringExpression("unpack")));
        Ast.GlobalVariableExpression(newproxyVar);
        Ast.GlobalVariableExpression(setmetatableVar);
        Ast.GlobalVariableExpression(getmetatableVar);
        Ast.GlobalVariableExpression(selectVar);
        Ast.TableConstructorExpression({
            Ast.KeyedTableEntry(Ast.StringExpression("n"), Ast.FunctionCallExpression(
                Ast.GlobalVariableExpression(selectVar), {Ast.StringExpression("#"), Ast.VarargExpression()})),
            Ast.TableEntry(Ast.VarargExpression());
        });
        Ast.GlobalVariableExpression(tonumberVar);
        Ast.GlobalVariableExpression(errorVar);
        Ast.GlobalVariableExpression(getfenvVar);
        Ast.GlobalVariableExpression(setfenvVar);
    }

    local functionNode = Ast.FunctionLiteralExpression({
      items[ids[1]], items[ids[2]], items[ids[3]], items[ids[4]],
      items[ids[5]], items[ids[6]], items[ids[7]], items[ids[8]], items[ids[9]],
      items[ids[10]], items[ids[11]],
      unpack(util.shuffle(tbl))
    }, Ast.Block({
        Ast.AssignmentStatement(assignmentStatLhs, assignmentStatRhs);
        Ast.ReturnStatement{
            Ast.FunctionCallExpression(Ast.FunctionCallExpression(Ast.VariableExpression(self.createVarargClosureVar), {
                    Ast.NumberExpression(self.startBlockId);
                    Ast.TableConstructorExpression(upvalEntries);
                    Ast.VariableExpression(self.envVar);
                }), {Ast.FunctionCallExpression(self:unpack(), {Ast.VariableExpression(argVar)})});
        }
    }));

    return Source.fill(Ast.TopNode(Ast.Block({
        Ast.ReturnStatement{Ast.FunctionCallExpression(functionNode, {
            astItems[ids[1]], astItems[ids[2]], astItems[ids[3]], astItems[ids[4]],
            astItems[ids[5]], astItems[ids[6]], astItems[ids[7]], astItems[ids[8]], astItems[ids[9]],
            astItems[ids[10]], astItems[ids[11]],
        })};
    })), Source.generated('Cff'));
end

-- Each wrapper reads its own environment at entry, before tail-calling the VM.
-- The VM keeps this table in its call frame so recursion and yields are isolated.
function Compiler:closureEnvironment(inheritedVar)
    return Ast.OrExpression(Ast.AndExpression(
        Ast.VariableExpression(self.getfenvVar),
        Ast.FunctionCallExpression(Ast.VariableExpression(self.getfenvVar), {Ast.NumberExpression(1)})
    ), Ast.VariableExpression(inheritedVar));
end

function Compiler:inheritClosureEnvironment(funcVar, envVar)

    return Ast.IfStatement(Ast.VariableExpression(self.setfenvVar), Ast.Block({
        Ast.FunctionCallStatement(Ast.VariableExpression(self.setfenvVar), {
            Ast.VariableExpression(funcVar),
            Ast.VariableExpression(envVar),
        }),
    }), {});
end

function Compiler:getCreateClosureVar(argCount)
    if not self.createClosureVars[argCount] then
        local var = Ast.LocalSymbol();


        local createClosurePosArg = Ast.LocalSymbol();
        local createClosureUpvalsArg = Ast.LocalSymbol();
        local createClosureEnvArg = Ast.LocalSymbol();
        local createClosureProxyObject = Ast.LocalSymbol();
        local createClosureFuncVar = Ast.LocalSymbol();


        local  argsTb, argsTb2 = {}, {};
        for i = 1, argCount do
            local arg = Ast.LocalSymbol()
            argsTb[i] = Ast.VariableExpression(arg);
            argsTb2[i] = Ast.TableEntry(Ast.VariableExpression(arg));
        end
        table.insert(argsTb2, Ast.KeyedTableEntry(Ast.StringExpression("n"), Ast.NumberExpression(argCount)));

        local val = Ast.FunctionLiteralExpression({
            Ast.VariableExpression(createClosurePosArg),
            Ast.VariableExpression(createClosureUpvalsArg),
            Ast.VariableExpression(createClosureEnvArg),
        }, Ast.Block({
                Ast.LocalVariableDeclaration({
                    createClosureProxyObject
                }, {
                    Ast.FunctionCallExpression(Ast.VariableExpression(self.upvaluesProxyFunctionVar), {
                        Ast.VariableExpression(createClosureUpvalsArg)
                    })
                }),
                Ast.LocalVariableDeclaration({createClosureFuncVar},{
                    Ast.FunctionLiteralExpression(argsTb,
                    Ast.Block({
                        Ast.ReturnStatement{
                            Ast.FunctionCallExpression(Ast.VariableExpression(self.containerFuncVar), {
                                Ast.VariableExpression(createClosurePosArg),
                                Ast.TableConstructorExpression(argsTb2),
                                Ast.VariableExpression(createClosureUpvalsArg),
                                Ast.VariableExpression(createClosureProxyObject),
                                self:closureEnvironment(createClosureEnvArg)
                            })
                        }
                    })
                    );
                });
                self:inheritClosureEnvironment(createClosureFuncVar, createClosureEnvArg);
                Ast.ReturnStatement{Ast.VariableExpression(createClosureFuncVar)}
            })
        );
        self.createClosureVars[argCount] = {
            symbol = var,
            var = Ast.AssignmentVariable(var),
            val = val,
        }
    end


    local var = self.createClosureVars[argCount].symbol;
    return var;
end

return Compiler;
`,"prometheus.cff.constants":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- constants.lua
--
-- This Script contains the compiler constants shared across modules.

return {
    MAX_REGS = 100,
    MAX_REGS_MUL = 0,
}

`,"prometheus.cff.emit":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- emit.lua
--
-- This Script contains the container function body emission for the compiler.

local Ast = require("prometheus.ast");
local util = require("prometheus.util");
local constants = require("prometheus.cff.constants");
local Source = require("prometheus.source");
local AstKind = Ast.AstKind;

local MAX_REGS = constants.MAX_REGS;
-- Merged multi-assignments are inflated later by ProxifyLocals (each target
-- becomes a proxy-table write costing 2 extra registers) and SplitStrings.
-- Cap the pre-inflation cost so the real Lua 5.4 register need stays well
-- under the 254-slot limit even with the container's reserved locals.
local MERGE_CAP = math.floor((255 - MAX_REGS - 40) / 3);

return function(Compiler)
    local function hasAnyEntries(tbl)
        return type(tbl) == "table" and next(tbl) ~= nil;
    end

    local function unionLookupTables(a, b)
        local out = {};
        for k, v in pairs(a or {}) do
            out[k] = v;
        end
        for k, v in pairs(b or {}) do
            out[k] = v;
        end
        return out;
    end

    local function assignmentSlotCost(statement)
        local slots = #statement.rhs;
        for _, target in ipairs(statement.lhs) do
            -- Indexed targets may keep both their table and key in temporary
            -- slots while Lua evaluates the right-hand values.
            if target.kind == AstKind.AssignmentIndexing then
                slots = slots + 2;
            end
        end
        return slots;
    end

    local function canMergeParallelAssignmentStatements(statA, statB, sourceMap)
        if type(statA) ~= "table" or type(statB) ~= "table" then
            return false;
        end
        if statA.isCleanup ~= statB.isCleanup then
            return false;
        end

        if statA.usesUpvals or statB.usesUpvals then
            return false;
        end

        local a = statA.statement;
        local b = statB.statement;
        if type(a) ~= "table" or type(b) ~= "table" then
            return false;
        end
        if sourceMap and not Source.sameLine(a.sourceSpan, b.sourceSpan) then
            return false;
        end
        if a.kind ~= AstKind.AssignmentStatement or b.kind ~= AstKind.AssignmentStatement then
            return false;
        end

        if type(a.lhs) ~= "table" or type(a.rhs) ~= "table" or type(b.lhs) ~= "table" or type(b.rhs) ~= "table" then
            return false;
        end
        -- Leave room for the container's locals by keeping merged assignments'
        -- temporary slot cost within the register budget, including spill targets.
        if assignmentSlotCost(a) + assignmentSlotCost(b) > MERGE_CAP then
            return false;
        end

        if #a.lhs ~= #a.rhs or #b.lhs ~= #b.rhs then
            return false;
        end

        -- Avoid merging vararg/call assignments because they can affect multi-return behavior.
        local function hasUnsafeRhs(rhsList)
            for _, rhsExpr in ipairs(rhsList) do
                if type(rhsExpr) ~= "table" then
                    return true;
                end
                local kind = rhsExpr.kind;
                if kind == AstKind.FunctionCallExpression or kind == AstKind.PassSelfFunctionCallExpression or kind == AstKind.VarargExpression then
                    return true;
                end
            end
            return false;
        end
        if hasUnsafeRhs(a.rhs) or hasUnsafeRhs(b.rhs) then
            return false;
        end

        local aReads = type(statA.reads) == "table" and statA.reads or {};
        local aWrites = type(statA.writes) == "table" and statA.writes or {};
        local bReads = type(statB.reads) == "table" and statB.reads or {};
        local bWrites = type(statB.writes) == "table" and statB.writes or {};

        -- Allow merging even if one statement has no writes (e.g., x = o(x) style assignments)
        -- Only require that at least one of them has writes
        if not hasAnyEntries(aWrites) and not hasAnyEntries(bWrites) then
            return false;
        end

        for r in pairs(aReads) do
            if bWrites[r] then
                return false;
            end
        end

        for r, b in pairs(aWrites) do
            if bWrites[r] or bReads[r] then
                return false;
            end
        end

        return true;
    end

    local function mergeParallelAssignmentStatements(statA, statB)
        local lhs = {};
        local rhs = {};
        local aLhs, bLhs = statA.statement.lhs, statB.statement.lhs;
        local aRhs, bRhs = statA.statement.rhs, statB.statement.rhs;
        for i = 1, #aLhs do lhs[i] = aLhs[i]; end
        for i = 1, #bLhs do lhs[#aLhs + i] = bLhs[i]; end
        for i = 1, #aRhs do rhs[i] = aRhs[i]; end
        for i = 1, #bRhs do rhs[#aRhs + i] = bRhs[i]; end

        return {
            statement = Source.inherit(Ast.AssignmentStatement(lhs, rhs), statA.statement),
            writes = unionLookupTables(statA.writes, statB.writes),
            reads = unionLookupTables(statA.reads, statB.reads),
            usesUpvals = statA.usesUpvals or statB.usesUpvals,
            isCleanup = statA.isCleanup,
        };
    end

    local function mergeAdjacentParallelAssignments(blockstats, sourceMap)
        local merged = {};
        local i = 1;
        while i <= #blockstats do
            local stat = blockstats[i];
            i = i + 1;

            while i <= #blockstats and canMergeParallelAssignmentStatements(stat, blockstats[i], sourceMap) do
                stat = mergeParallelAssignmentStatements(stat, blockstats[i]);
                i = i + 1;
            end

            table.insert(merged, stat);
        end
        return merged;
    end

    function Compiler:emitContainerFuncBody()
        local blocks = {};

        util.shuffle(self.blocks);

        for i, block in ipairs(self.blocks) do
            local id = block.id;
            local blockstats = block.statements;

            for i = 2, #blockstats do
                local stat = blockstats[i];
                local reads = stat.reads;
                local writes = stat.writes;
                local maxShift = 0;
                local usesUpvals = stat.usesUpvals;
                for shift = 1, i - 1 do
                    local stat2 = blockstats[i - shift];

                    -- Collection may happen during any operation, including allocation.
                    if stat.isCleanup or stat2.isCleanup then
                        break;
                    end

                    if stat2.usesUpvals and usesUpvals then
                        break;
                    end

                    local reads2 = stat2.reads;
                    local writes2 = stat2.writes;
                    local f = true;

                    for r, b in pairs(reads2) do
                        if(writes[r]) then
                            f = false;
                            break;
                        end
                    end

                    if f then
                        for r, b in pairs(writes2) do
                            if(writes[r]) then
                                f = false;
                                break;
                            end
                            if(reads[r]) then
                                f = false;
                                break;
                            end
                        end
                    end

                    if not f then
                        break
                    end

                    maxShift = shift;
                end

                local shift = math.random(0, maxShift);
                for j = 1, shift do
                    blockstats[i - j], blockstats[i - j + 1] = blockstats[i - j + 1], blockstats[i - j];
                end
            end

            local mergedBlockStats = mergeAdjacentParallelAssignments(blockstats, self.sourceMap);
            for _=1, 7 do
                mergedBlockStats = mergeAdjacentParallelAssignments(mergedBlockStats, self.sourceMap);
            end

            blockstats = {};
            for _, stat in ipairs(mergedBlockStats) do
                table.insert(blockstats, stat.statement);
            end

            local block = { id = id, index = i, block = Ast.Block(blockstats) }
            -- Block IDs can overlap list indices; keep this table an ordered list.
            table.insert(blocks, block);
        end

        table.sort(blocks, function(a, b) return a.id < b.id end);

        -- Build a strict threshold condition between adjacent block IDs.
        -- Using a midpoint avoids exact-id comparisons while preserving dispatch.
        local function buildBlockThresholdCondition(leftId, rightId, useAndOr)
            -- Keep the midpoint strictly between the IDs, even when consecutive.
            local bound = (leftId + rightId) / 2;
            local posExpr = self:pos();
            local boundExpr = Ast.NumberExpression(bound);

            if useAndOr then
                -- Kept for compatibility with caller variations.
                return Ast.LessThanExpression(posExpr, boundExpr);
            else
                local variant = math.random(1, 2);
                if variant == 1 then
                    return Ast.LessThanExpression(posExpr, boundExpr);
                else
                    return Ast.GreaterThanExpression(boundExpr, posExpr);
                end
            end
        end

        -- Build an elseif chain for a range of blocks
        local function buildElseifChain(tb, l, r)
            -- Handle invalid range by returning an empty block
            if r < l then
                return Ast.Block({});
            end

            local len = r - l + 1;

            -- For single block
            if len == 1 then
                return tb[l].block;
            end

            -- For small ranges, use elseif chain
            if len <= 4 then
                local elseifs = {};

                -- First block uses the first midpoint threshold
                local firstCondition = buildBlockThresholdCondition(tb[l].id, tb[l + 1].id, false);
                local firstBlock = tb[l].block;

                -- Middle blocks use their upper midpoint threshold
                for i = l + 1, r - 1 do
                    local condition = buildBlockThresholdCondition(tb[i].id, tb[i + 1].id, false);
                    table.insert(elseifs, {
                        condition = condition,
                        body = tb[i].block
                    });
                end

                -- Last block becomes else
                local elseBlock = tb[r].block;

                return Ast.Block({
                    Ast.IfStatement(firstCondition, firstBlock, elseifs, elseBlock);
                });
            end

            -- For larger ranges, use binary split with and/or chaining
            local mid = l + math.ceil(len / 2);
            local leftMaxId = tb[mid - 1].id;
            local rightMinId = tb[mid].id;
            -- IDs are 24-bit integers, so half-integer midpoints are exact.
            -- Rounding would make consecutive IDs share a dispatch branch.
            local bound = (leftMaxId + rightMinId) / 2;
            local lBlock = buildElseifChain(tb, l, mid - 1);
            local rBlock = buildElseifChain(tb, mid, r);

            -- Randomly choose between different condition styles
            local condStyle = math.random(1, 3);
            local condition;
            local trueBlock, falseBlock;

            if condStyle == 1 then
                -- pos < bound
                condition = Ast.LessThanExpression(self:pos(), Ast.NumberExpression(bound));
                trueBlock, falseBlock = lBlock, rBlock;
            elseif condStyle == 2 then
                -- bound > pos
                condition = Ast.GreaterThanExpression(Ast.NumberExpression(bound), self:pos());
                trueBlock, falseBlock = lBlock, rBlock;
            else
                -- Equivalent split using strict > with branches reversed.
                condition = Ast.GreaterThanExpression(self:pos(), Ast.NumberExpression(bound));
                trueBlock, falseBlock = rBlock, lBlock;
            end

            return Ast.Block({
                Ast.IfStatement(condition, trueBlock, {}, falseBlock);
            });
        end

        local whileBody = buildElseifChain(blocks, 1, #blocks);



        local declarations = {
            self.returnVar,
        }

        for i, var in pairs(self.registerVars) do
            if(i ~= MAX_REGS) then
                table.insert(declarations, var);
            end
        end

        local stats = {}

        if self.maxUsedRegister >= MAX_REGS then
            table.insert(stats, Ast.LocalVariableDeclaration({self.registerVars[MAX_REGS]}, {Ast.TableConstructorExpression({})}));
        end

        table.insert(stats, Ast.LocalVariableDeclaration(util.shuffle(declarations), {}));

        table.insert(stats, Ast.WhileStatement(whileBody, Ast.VariableExpression(self.posVar)));


        table.insert(stats, Ast.AssignmentStatement({
            Ast.AssignmentVariable(self.posVar)
        }, {
            Ast.LenExpression(Ast.VariableExpression(self.detectGcCollectVar))
        }));

        table.insert(stats, Ast.ReturnStatement{
            Ast.FunctionCallExpression(self:unpack(), {
                Ast.VariableExpression(self.returnVar)
            });
        });

        return Ast.Block(stats);
    end
end
`,"prometheus.cff.expressions.and":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- and.lua
--
-- This Script contains the expression handler for the AndExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local posState = self.registers[self.POS_REGISTER];
    self.registers[self.POS_REGISTER] = self.VAR_REGISTER;

    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i ~= 1 then
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end

    local resReg = regs[1];
    local tmpReg;

    if posState then
        tmpReg = self:allocRegister(false);
        self:addStatement(self:copyRegisters({tmpReg}, {self.POS_REGISTER}), {tmpReg}, {self.POS_REGISTER}, false);
    end

    local lhsReg = self:compileExpression(expression.lhs, funcDepth, 1)[1];
    if expression.rhs.isConstant then
        local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];
        self:addStatement(self:setRegister(resReg, Ast.AndExpression(self:register(lhsReg), self:register(rhsReg))), {resReg}, {lhsReg, rhsReg}, false);
        if tmpReg then
            self:freeRegister(tmpReg, false);
        end
        self:freeRegister(lhsReg, false);
        self:freeRegister(rhsReg, false);
        return regs;
    end

    local block1, block2 = self:createBlock(), self:createBlock();
    self:addStatement(self:copyRegisters({resReg}, {lhsReg}), {resReg}, {lhsReg}, false);
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(lhsReg), Ast.NumberExpression(block1.id)), Ast.NumberExpression(block2.id))), {self.POS_REGISTER}, {lhsReg}, false);
    self:freeRegister(lhsReg, false);
    do
        self:setActiveBlock(block1);
        local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];
        self:addStatement(self:copyRegisters({resReg}, {rhsReg}), {resReg}, {rhsReg}, false);
        self:freeRegister(rhsReg, false);

        self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(block2.id)), {self.POS_REGISTER}, {}, false);
    end

    self.registers[self.POS_REGISTER] = posState;

    self:setActiveBlock(block2);
    if tmpReg then
        self:addStatement(self:copyRegisters({self.POS_REGISTER}, {tmpReg}), {self.POS_REGISTER}, {tmpReg}, false);
        self:freeRegister(tmpReg, false);
    end

    return regs;
end;
`,"prometheus.cff.expressions.binary":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- binary.lua
--
-- This Script contains the expression handler for the Binary operations (Add, Sub, Mul, Div, etc.).

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local lhsReg = self:compileExpression(expression.lhs, funcDepth, 1)[1];
            local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];

            local binaryExpr = Ast[expression.kind](self:register(lhsReg), self:register(rhsReg));
            self:addStatement(self:setRegister(regs[i], binaryExpr), {regs[i]}, {lhsReg, rhsReg}, true);
            self:freeRegister(rhsReg, false);
            self:freeRegister(lhsReg, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;
`,"prometheus.cff.expressions.boolean":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- boolean.lua
--
-- This Script contains the expression handler for the BooleanExpression.

local Ast = require("prometheus.ast");

local expressionEvaluators = {
    [Ast.GreaterThanExpression] = function(left, right)
        return left > right
    end,
    [Ast.LessThanExpression] = function(left, right)
        return left < right
    end,
    [Ast.GreaterThanOrEqualsExpression] = function(left, right)
        return left >= right
    end,
    [Ast.LessThanOrEqualsExpression] = function(left, right)
        return left <= right
    end,
    [Ast.NotEqualsExpression] = function(left, right)
        return left ~= right
    end,
}

local function createRandomASTCFlowExpression(resultBool)
    local expTB = {
        Ast.GreaterThanExpression,
        Ast.LessThanExpression,
        Ast.GreaterThanOrEqualsExpression,
        Ast.LessThanOrEqualsExpression,
        Ast.NotEqualsExpression
    }

    local leftInt, rightInt, boolResult, randomExp
    repeat
        randomExp = expTB[math.random(1, #expTB)]
        leftInt = Ast.NumberExpression(math.random(1, 2^24))
        rightInt = Ast.NumberExpression(math.random(1, 2^24))
        boolResult = expressionEvaluators[randomExp](leftInt.value, rightInt.value)
    until boolResult == resultBool

    return randomExp(leftInt, rightInt, false)
end

return function(self, expression, _, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            self:addStatement(self:setRegister(regs[i], createRandomASTCFlowExpression(expression.value)), {regs[i]}, {}, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;
`,"prometheus.cff.expressions.function_call":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- function_call.lua
--
-- This Script contains the expression handler for the FunctionCallExpression.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, expression, funcDepth, numReturns)
    local baseReg = self:compileExpression(expression.base, funcDepth, 1)[1];

    local retRegs = {};
    local returnAll = numReturns == self.RETURN_ALL;
    if returnAll then
        retRegs[1] = self:allocRegister(false);
    else
        for i = 1, numReturns do
            retRegs[i] = self:allocRegister(false);
        end
    end

    local regs = {};
    local args = {};
    for i, expr in ipairs(expression.args) do
        if i == #expression.args and (expr.kind == AstKind.FunctionCallExpression or expr.kind == AstKind.PassSelfFunctionCallExpression or expr.kind == AstKind.VarargExpression) then
            local reg = self:compileExpression(expr, funcDepth, self.RETURN_ALL)[1];
            table.insert(args, Ast.FunctionCallExpression(
                self:unpack(),
                {self:register(reg)}));
            table.insert(regs, reg);
        else
            local reg = self:compileExpression(expr, funcDepth, 1)[1];
            table.insert(args, self:register(reg));
            table.insert(regs, reg);
        end
    end

    if returnAll then
        self:addStatement(self:setRegister(retRegs[1], self:pack({self:functionCall(baseReg, args)})), {retRegs[1]}, {baseReg, unpack(regs)}, true);
    else
        if numReturns > 1 then
            local tmpReg = self:allocRegister(false);

            self:addStatement(self:setRegister(tmpReg, Ast.TableConstructorExpression{Ast.TableEntry(self:functionCall(baseReg, args))}), {tmpReg}, {baseReg, unpack(regs)}, true);


            for i, reg in ipairs(retRegs) do
                self:addStatement(self:setRegister(reg, Ast.IndexExpression(self:register(tmpReg), Ast.NumberExpression(i))), {reg}, {tmpReg}, false);
            end

            self:freeRegister(tmpReg, false);
        else
            self:addStatement(self:setRegister(retRegs[1], self:functionCall(baseReg, args)), {retRegs[1]}, {baseReg, unpack(regs)}, true);
        end
    end

    self:freeRegister(baseReg, false);
    for i, reg in ipairs(regs) do
        self:freeRegister(reg, false);
    end

    return retRegs;
end;
`,"prometheus.cff.expressions.function_literal":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- function_literal.lua
--
-- This Script contains the expression handler for the FunctionLiteralExpression

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        if i == 1 then
            regs[i] = self:compileFunction(expression, funcDepth);
        else
            regs[i] = self:allocRegister();
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.if_else":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- if_else.lua
--
-- This Script contains the statement handler for the IfElseExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
	local posState = self.registers[self.POS_REGISTER];
    self.registers[self.POS_REGISTER] = self.VAR_REGISTER;

	local regs = {};
	for i = 1, numReturns do
		regs[i] = self:allocRegister();
		if i ~= 1 then
			self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
		end
	end

	local resReg = regs[1];
	local tmpReg;

	if posState then
        tmpReg = self:allocRegister(false);
        self:addStatement(self:copyRegisters({tmpReg}, {self.POS_REGISTER}), {tmpReg}, {self.POS_REGISTER}, false);
    end

	local conditionReg = self:compileExpression(expression.condition, funcDepth, 1)[1];

	local finalBlock = self:createBlock();
	local nextBlock = self:createBlock();
	local innerBlock = self:createBlock();

	self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(innerBlock.id)), Ast.NumberExpression(nextBlock.id))), {self.POS_REGISTER}, {conditionReg}, false);
	self:freeRegister(conditionReg, false);

	self:setActiveBlock(innerBlock);
	local trueReg = self:compileExpression(expression.true_value, funcDepth, 1)[1];
	self:addStatement(self:copyRegisters({resReg}, {trueReg}), {resReg}, {trueReg}, false);
	self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);

	for _, elif in ipairs(expression.elseifs) do
		self:setActiveBlock(nextBlock);
		conditionReg = self:compileExpression(elif.condition, funcDepth, 1)[1];
		local elifBlock = self:createBlock();
		nextBlock = self:createBlock();
		self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(elifBlock.id)), Ast.NumberExpression(nextBlock.id))), {self.POS_REGISTER}, {conditionReg}, false);
		self:freeRegister(conditionReg, false);

		self:setActiveBlock(elifBlock);
		local valueReg = self:compileExpression(elif.value, funcDepth, 1)[1];
		self:addStatement(self:copyRegisters({resReg}, {valueReg}), {resReg}, {valueReg}, false);
		self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);
	end

	self:setActiveBlock(nextBlock);
	local falseReg = self:compileExpression(expression.false_value, funcDepth, 1)[1];
	self:addStatement(self:copyRegisters({resReg}, {falseReg}), {resReg}, {falseReg}, false);
	self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);

	self.registers[self.POS_REGISTER] = posState;

	self:setActiveBlock(finalBlock);
    if tmpReg then
        self:addStatement(self:copyRegisters({self.POS_REGISTER}, {tmpReg}), {self.POS_REGISTER}, {tmpReg}, false);
        self:freeRegister(tmpReg, false);
    end

	return regs;
end`,"prometheus.cff.expressions.index":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- index.lua
--
-- This Script contains the expression handler for the IndexExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local baseReg = self:compileExpression(expression.base, funcDepth, 1)[1];
            local indexReg = self:compileExpression(expression.index, funcDepth, 1)[1];



            self:addStatement(self:setRegister(regs[i], Ast.IndexExpression(self:register(baseReg), self:register(indexReg))), {regs[i]}, {baseReg, indexReg}, true);

            self:freeRegister(baseReg, false);
            self:freeRegister(indexReg, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;
`,"prometheus.cff.expressions.len":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- len.lua
--
-- This Script contains the expression handler for the LenExpression

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];

            self:addStatement(self:setRegister(regs[i], Ast.LenExpression(self:register(rhsReg))), {regs[i]}, {rhsReg}, true);
            self:freeRegister(rhsReg, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.negate":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- negate.lua
--
-- This Script contains the expression handler for the NegateExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];

            self:addStatement(self:setRegister(regs[i], Ast.NegateExpression(self:register(rhsReg))), {regs[i]}, {rhsReg}, true);
            self:freeRegister(rhsReg, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.nil":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- nil.lua
--
-- This Script contains the expression handler for the NilExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
    end
    return regs;
end;

`,"prometheus.cff.expressions.not":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- not.lua
--
-- This Script contains the expression handler for the NotExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];

            self:addStatement(self:setRegister(regs[i], Ast.NotExpression(self:register(rhsReg))), {regs[i]}, {rhsReg}, false);
            self:freeRegister(rhsReg, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.number":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- number.lua
--
-- This Script contains the expression handler for the NumberExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            if type(expression.value) == "number" and expression.value == 0 and 1 / expression.value < 0 then
                -- Keep negative zero out of native Lua 5.1 numeric constants.
                -- The register read makes this runtime negation distinct from a -0 literal.
                self:addStatement(self:setRegister(regs[i], Ast.NumberExpression(0)), {regs[i]}, {}, false);
                self:addStatement(self:setRegister(regs[i], Ast.NegateExpression(self:register(regs[i]))), {regs[i]}, {regs[i]}, false);
            else
                self:addStatement(self:setRegister(regs[i], Ast.NumberExpression(expression.value)), {regs[i]}, {}, false);
            end
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.or":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- or.lua
--
-- This Script contains the expression handler for the OrExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local posState = self.registers[self.POS_REGISTER];
    self.registers[self.POS_REGISTER] = self.VAR_REGISTER;

    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i ~= 1 then
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end

    local resReg = regs[1];
    local tmpReg;

    if posState then
        tmpReg = self:allocRegister(false);
        self:addStatement(self:copyRegisters({tmpReg}, {self.POS_REGISTER}), {tmpReg}, {self.POS_REGISTER}, false);
    end

    local lhsReg = self:compileExpression(expression.lhs, funcDepth, 1)[1];
    if expression.rhs.isConstant then
        local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];
        self:addStatement(self:setRegister(resReg, Ast.OrExpression(self:register(lhsReg), self:register(rhsReg))), {resReg}, {lhsReg, rhsReg}, false);
        if tmpReg then
            self:freeRegister(tmpReg, false);
        end
        self:freeRegister(lhsReg, false);
        self:freeRegister(rhsReg, false);
        return regs;
    end

    local block1, block2 = self:createBlock(), self:createBlock();
    self:addStatement(self:copyRegisters({resReg}, {lhsReg}), {resReg}, {lhsReg}, false);
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(lhsReg), Ast.NumberExpression(block2.id)), Ast.NumberExpression(block1.id))), {self.POS_REGISTER}, {lhsReg}, false);
    self:freeRegister(lhsReg, false);

    do
        self:setActiveBlock(block1);
        local rhsReg = self:compileExpression(expression.rhs, funcDepth, 1)[1];
        self:addStatement(self:copyRegisters({resReg}, {rhsReg}), {resReg}, {rhsReg}, false);
        self:freeRegister(rhsReg, false);


        self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(block2.id)), {self.POS_REGISTER}, {}, false);
    end

    self.registers[self.POS_REGISTER] = posState;

    self:setActiveBlock(block2);
    if tmpReg then
        self:addStatement(self:copyRegisters({self.POS_REGISTER}, {tmpReg}), {self.POS_REGISTER}, {tmpReg}, false);
        self:freeRegister(tmpReg, false);
    end

    return regs;
end;
`,"prometheus.cff.expressions.pass_self_function_call":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- pass_self_function_call.lua
--
-- This Script contains the expression handler for the PassSelfFunctionCallExpression.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, expression, funcDepth, numReturns)
    local baseReg = self:compileExpression(expression.base, funcDepth, 1)[1];
    local retRegs = {};
    local returnAll = numReturns == self.RETURN_ALL;
    if returnAll then
        retRegs[1] = self:allocRegister(false);
    else
        for i = 1, numReturns do
            retRegs[i] = self:allocRegister(false);
        end
    end

    local args = { self:register(baseReg) };
    local regs = { baseReg };

    for i, expr in ipairs(expression.args) do
        if i == #expression.args and (expr.kind == AstKind.FunctionCallExpression or expr.kind == AstKind.PassSelfFunctionCallExpression or expr.kind == AstKind.VarargExpression) then
            local reg = self:compileExpression(expr, funcDepth, self.RETURN_ALL)[1];
            table.insert(args, Ast.FunctionCallExpression(
                self:unpack(),
                {self:register(reg)}));
            table.insert(regs, reg);
        else
            local reg = self:compileExpression(expr, funcDepth, 1)[1];
            table.insert(args, self:register(reg));
            table.insert(regs, reg);
        end
    end

    if returnAll or numReturns > 1 then
        local tmpReg = self:allocRegister(false);

        self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(expression.passSelfFunctionName)), {tmpReg}, {}, false);
        self:addStatement(self:setRegister(tmpReg, Ast.IndexExpression(self:register(baseReg), self:register(tmpReg))), {tmpReg}, {baseReg, tmpReg}, true);

        if returnAll then
            self:addStatement(self:setRegister(retRegs[1], self:pack({self:functionCall(tmpReg, args)})), {retRegs[1]}, {tmpReg, unpack(regs)}, true);
        else
            self:addStatement(self:setRegister(tmpReg, Ast.TableConstructorExpression{Ast.TableEntry(self:functionCall(tmpReg, args))}), {tmpReg}, {tmpReg, unpack(regs)}, true);

            for i, reg in ipairs(retRegs) do
                self:addStatement(self:setRegister(reg, Ast.IndexExpression(self:register(tmpReg), Ast.NumberExpression(i))), {reg}, {tmpReg}, false);
            end
        end

        self:freeRegister(tmpReg, false);
    else
        local tmpReg = retRegs[1] or self:allocRegister(false);

        self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(expression.passSelfFunctionName)), {tmpReg}, {}, false);
        self:addStatement(self:setRegister(tmpReg, Ast.IndexExpression(self:register(baseReg), self:register(tmpReg))), {tmpReg}, {baseReg, tmpReg}, true);
        self:addStatement(self:setRegister(retRegs[1], self:functionCall(tmpReg, args)), {retRegs[1]}, {baseReg, unpack(regs)}, true);
    end

    for i, reg in ipairs(regs) do
        self:freeRegister(reg, false);
    end

    return retRegs;
end;
`,"prometheus.cff.expressions.string":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- string.lua
--
-- This Script contains the expression handler for the StringExpression.

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns, 1 do
        regs[i] = self:allocRegister();
        if i == 1 then
            self:addStatement(self:setRegister(regs[i], Ast.StringExpression(expression.value)), {regs[i]}, {}, false);
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions.table_constructor":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- table_constructor.lua
--
-- This Script contains the expression handler for the TableConstructorExpression.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister();
        if i == 1 then
            local entries = {};
            local entryRegs = {};
            for i, entry in ipairs(expression.entries) do
                if entry.kind == AstKind.TableEntry then
                    local value = entry.value;
                    if i == #expression.entries and (value.kind == AstKind.FunctionCallExpression or value.kind == AstKind.PassSelfFunctionCallExpression or value.kind == AstKind.VarargExpression) then
                        local reg = self:compileExpression(entry.value, funcDepth, self.RETURN_ALL)[1];
                        table.insert(entries, Ast.TableEntry(Ast.FunctionCallExpression(
                            self:unpack(),
                            {self:register(reg)})));
                        table.insert(entryRegs, reg);
                    else
                        local reg = self:compileExpression(entry.value, funcDepth, 1)[1];
                        table.insert(entries, Ast.TableEntry(self:register(reg)));
                        table.insert(entryRegs, reg);
                    end
                else
                    local keyReg = self:compileExpression(entry.key, funcDepth, 1)[1];
                    local valReg = self:compileExpression(entry.value, funcDepth, 1)[1];
                    table.insert(entries, Ast.KeyedTableEntry(self:register(keyReg), self:register(valReg)));
                    table.insert(entryRegs, valReg);
                    table.insert(entryRegs, keyReg);
                end
            end
            self:addStatement(self:setRegister(regs[i], Ast.TableConstructorExpression(entries)), {regs[i]}, entryRegs, false);
            for i, reg in ipairs(entryRegs) do
                self:freeRegister(reg, false);
            end
        else
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;
`,"prometheus.cff.expressions.vararg":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- vararg.lua
--
-- This Script contains the expression handler for the VarargExpression

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    if numReturns == self.RETURN_ALL then
        return {self.varargReg};
    end
    local regs = {};
    for i = 1, numReturns do
        regs[i] = self:allocRegister(false);
        self:addStatement(self:setRegister(regs[i], Ast.IndexExpression(self:register(self.varargReg), Ast.NumberExpression(i))), {regs[i]}, {self.varargReg}, false);
    end
    return regs;
end;

`,"prometheus.cff.expressions.variable":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- variable.lua
--
-- This Script contains the expression handler for the VariableExpression

local Ast = require("prometheus.ast");

return function(self, expression, funcDepth, numReturns)
    local regs = {};
    for i = 1, numReturns do
        if i == 1 then
            if expression.kind == Ast.AstKind.GlobalVariableExpression then
                regs[i] = self:allocRegister(false);
                local tmpReg = self:allocRegister(false);
                self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(expression.name)), {tmpReg}, {}, false);
                self:addStatement(self:setRegister(regs[i], Ast.IndexExpression(self:env(), self:register(tmpReg))), {regs[i]}, {tmpReg}, true);
                self:freeRegister(tmpReg, false);
            else
                if self.scopeFunctionDepths[expression.scope] == funcDepth then
                    if self:isUpvalue(expression.scope, expression.id) then
                        local reg = self:allocRegister(false);
                        local varReg = self:getVarRegister(expression.scope, expression.id, funcDepth, nil);
                        self:addStatement(self:setRegister(reg, self:getUpvalueMember(self:register(varReg))), {reg}, {varReg}, true);
                        regs[i] = reg;
                    else
                        regs[i] = self:getVarRegister(expression.scope, expression.id, funcDepth, nil);
                    end
                else
                    local reg = self:allocRegister(false);
                    local upvalId = self:getUpvalueId(expression.scope, expression.id);
                    self:addStatement(self:setRegister(reg, self:getUpvalueMember(Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(upvalId)))), {reg}, {}, true);
                    regs[i] = reg;
                end
            end
        else
            regs[i] = self:allocRegister();
            self:addStatement(self:setRegister(regs[i], Ast.NilExpression()), {regs[i]}, {}, false);
        end
    end
    return regs;
end;

`,"prometheus.cff.expressions":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- expressions.lua
--
-- This Script contains the expression handlers: exports handler table keyed by AstKind.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

local handlers = {};
local expressions = "prometheus.cff.expressions.";
local function requireExpression(name)
    return require(expressions .. name);
end
handlers[AstKind.StringExpression] = requireExpression("string");
handlers[AstKind.NumberExpression] = requireExpression("number");
handlers[AstKind.BooleanExpression] = requireExpression("boolean");
handlers[AstKind.NilExpression] = requireExpression("nil");
handlers[AstKind.VariableExpression] = requireExpression("variable");
handlers[AstKind.GlobalVariableExpression] = requireExpression("variable");
handlers[AstKind.FunctionCallExpression] = requireExpression("function_call");
handlers[AstKind.PassSelfFunctionCallExpression] = requireExpression("pass_self_function_call");
handlers[AstKind.IndexExpression] = requireExpression("index");
handlers[AstKind.NotExpression] = requireExpression("not");
handlers[AstKind.NegateExpression] = requireExpression("negate");
handlers[AstKind.LenExpression] = requireExpression("len");
handlers[AstKind.OrExpression] = requireExpression("or");
handlers[AstKind.AndExpression] = requireExpression("and");
handlers[AstKind.TableConstructorExpression] = requireExpression("table_constructor");
handlers[AstKind.FunctionLiteralExpression] = requireExpression("function_literal");
handlers[AstKind.VarargExpression] = requireExpression("vararg");
handlers[AstKind.IfElseExpression] = requireExpression("if_else");

-- Binary ops share one handler
local binaryHandler = requireExpression("binary");
handlers[AstKind.LessThanExpression] = binaryHandler;
handlers[AstKind.GreaterThanExpression] = binaryHandler;
handlers[AstKind.LessThanOrEqualsExpression] = binaryHandler;
handlers[AstKind.GreaterThanOrEqualsExpression] = binaryHandler;
handlers[AstKind.NotEqualsExpression] = binaryHandler;
handlers[AstKind.EqualsExpression] = binaryHandler;
handlers[AstKind.StrCatExpression] = binaryHandler;
handlers[AstKind.AddExpression] = binaryHandler;
handlers[AstKind.SubExpression] = binaryHandler;
handlers[AstKind.MulExpression] = binaryHandler;
handlers[AstKind.DivExpression] = binaryHandler;
handlers[AstKind.ModExpression] = binaryHandler;
handlers[AstKind.PowExpression] = binaryHandler;

return handlers;

`,"prometheus.cff.native":`-- Keep selected expressions native, bridging captures through Cff's shared cells.
local Ast = require('prometheus.ast')
local Kind = Ast.AstKind

local function walk(expression, previsit, postvisit)
    return require('prometheus.visitast')(Ast.TopNode(Ast.Block({
        Ast.ReturnStatement({expression}),
    })), previsit, postvisit)
end

local function captures(expression)
    local owned, variables, seen = {}, {}, {}
    walk(expression, function(node)
        if node.kind == Kind.Block and node.scope then
            owned[node.scope] = true
        end
    end)
    walk(expression, function(node)
        local isGlobal = node.kind == Kind.GlobalVariableExpression
            or node.kind == Kind.AssignmentGlobalVariable
            or (node.kind == Kind.FunctionDeclaration and not node.symbol)
        if (node.kind == Kind.VariableExpression or node.kind == Kind.AssignmentVariable
            or node.kind == Kind.FunctionDeclaration) and not isGlobal and node.symbol
            and not owned[node.symbol.scope] then
            local scope, id = node.symbol.scope, node.symbol.id
            seen[scope] = seen[scope] or {}
            if not seen[scope][id] then
                variables[#variables + 1] = {scope = scope, id = id, symbol = node.symbol}
                seen[scope][id] = #variables
            end
        end
    end)
    return variables, seen, owned
end

return function(Compiler)
    function Compiler:prepareNativeExpressions()
        self.nativeResults = {}
        for expression in pairs(self.nativeExpressions) do
            local variables = captures(expression)
            for _, variable in ipairs(variables) do
                self:makeUpvalue(variable.scope, variable.id)
            end
        end
    end

    function Compiler:compileNativeExpression(expression, funcDepth, numReturns)
        local variables, lookup, owned = captures(expression)
        local entries, reads = {}, {}
        for _, variable in ipairs(variables) do
            local depth = self.scopeFunctionDepths[variable.scope]
            local id
            if depth == funcDepth then
                local register = self:getVarRegister(variable.scope, variable.id, funcDepth)
                id = self:register(register)
                reads[#reads + 1] = register
            else
                local index = self:getUpvalueId(variable.scope, variable.id)
                id = Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(index))
            end
            entries[#entries + 1] = Ast.TableEntry(id)
        end

        -- The bridge parameters are bindings, so native locals can keep their
        -- symbols even when preferred names collide with each other or helpers.
        local proxySymbol = Ast.LocalSymbol('native_proxy')
        local envSymbol = Ast.LocalSymbol('native_env')
        local valuesSymbol = Ast.LocalSymbol('native_values')
        local resultSymbol = Ast.LocalSymbol('native_result')
        local function access(node, assignment)
            local base, index
            if node.kind == Kind.GlobalVariableExpression or node.kind == Kind.AssignmentGlobalVariable
                or (node.kind == Kind.FunctionDeclaration and not node.symbol) then
                local name = node.name
                if name == '_ENV' and not assignment then return Ast.VariableExpression(envSymbol) end
                base, index = Ast.VariableExpression(envSymbol), Ast.StringExpression(name)
            else
                local symbol = node.symbol
                local scope, id = symbol and symbol.scope, symbol and symbol.id
                local slot = scope and lookup[scope] and lookup[scope][id]
                if not slot then return end
                base = Ast.VariableExpression(valuesSymbol)
                index = Ast.IndexExpression(Ast.VariableExpression(proxySymbol), Ast.NumberExpression(slot))
            end
            if assignment then return Ast.AssignmentIndexing(base, index) end
            return Ast.IndexExpression(base, index)
        end
        walk(expression, nil, function(node)
            if node.kind == Kind.VariableExpression or node.kind == Kind.GlobalVariableExpression then return access(node, false) end
            if node.kind == Kind.AssignmentVariable or node.kind == Kind.AssignmentGlobalVariable then return access(node, true) end
            if node.kind == Kind.FunctionDeclaration and not owned[node.scope] then
                local target = access(node, false)
                if target then
                    for _, key in ipairs(node.indices) do
                        target = Ast.IndexExpression(target, Ast.StringExpression(key))
                    end
                    return Ast.AssignmentStatement({Ast.AssignmentIndexing(target.base, target.index)},
                        {Ast.FunctionLiteralExpression(node.args, node.body)})
                end
            end
        end)

        local statements = {Ast.LocalVariableDeclaration({resultSymbol}, {expression})}
        if expression.kind == Kind.FunctionLiteralExpression then
            statements[#statements + 1] = Ast.IfStatement(
                Ast.VariableExpression(self.setfenvVar), Ast.Block({
                    Ast.FunctionCallStatement(Ast.VariableExpression(self.setfenvVar), {
                        Ast.VariableExpression(resultSymbol), Ast.VariableExpression(envSymbol),
                    }),
                }), {})
        end
        statements[#statements + 1] = Ast.ReturnStatement({Ast.VariableExpression(resultSymbol)})
        local factory = Ast.FunctionLiteralExpression({proxySymbol, envSymbol, valuesSymbol}, Ast.Block(statements))
        self.nativeResults[expression] = expression
        local proxy = Ast.NilExpression()
        if #entries > 0 then
            proxy = Ast.FunctionCallExpression(Ast.VariableExpression(self.upvaluesProxyFunctionVar), {Ast.TableConstructorExpression(entries)})
        end
        local value = Ast.FunctionCallExpression(factory, {proxy, self:env(),
            Ast.VariableExpression(self.upvaluesTable)})
        local result = self:allocRegister(false)
        self:addStatement(self:setRegister(result, value), {result}, reads, true)
        local registers = {result}
        for i = 2, numReturns do
            registers[i] = self:allocRegister(false)
            self:addStatement(self:setRegister(registers[i], Ast.NilExpression()),
                {registers[i]}, {}, false)
        end
        return registers
    end
end
`,"prometheus.cff.register":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- register.lua
--
-- This Script contains the register management for the compiler.

local Ast = require("prometheus.ast");
local constants = require("prometheus.cff.constants");

local MAX_REGS = constants.MAX_REGS;

return function(Compiler)
    function Compiler:freeRegister(id, force)
        if force or not (self.registers[id] == self.VAR_REGISTER) then
            -- Releasing an allocator slot must also release its runtime reference.
            -- Control/return slots are reserved and never contain temporaries.
            if id ~= self.POS_REGISTER and id ~= self.RETURN_REGISTER then
                self:addStatement(self:setRegister(id, Ast.NilExpression()), {id}, {}, false, true);
            end
            self.usedRegisters = self.usedRegisters - 1;
            self.registers[id] = false
        end
    end

    function Compiler:isVarRegister(id)
        return self.registers[id] == self.VAR_REGISTER;
    end

    function Compiler:allocRegister(isVar)
        self.usedRegisters = self.usedRegisters + 1;

        -- Dispatch position and final returns outlive ordinary temporary slots.

        local id = 0;
        if self.usedRegisters < MAX_REGS * constants.MAX_REGS_MUL then
            repeat
                id = math.random(1, MAX_REGS - 1);
            until not self.registers[id];
        else
            repeat
                id = id + 1;
            until not self.registers[id];
        end

        if id > self.maxUsedRegister then
            self.maxUsedRegister = id;
        end

        if(isVar) then
            self.registers[id] = self.VAR_REGISTER;
        else
            self.registers[id] = true
        end
        return id;
    end

    function Compiler:isUpvalue(scope, id)
        return self.upvalVars[scope] and self.upvalVars[scope][id];
    end

    function Compiler:makeUpvalue(scope, id)
        if(not self.upvalVars[scope]) then
            self.upvalVars[scope] = {}
        end
        self.upvalVars[scope][id] = true;
    end

    function Compiler:getVarRegister(scope, id, functionDepth, potentialId)
        if(not self.registersForVar[scope]) then
            self.registersForVar[scope] = {};
            self.scopeFunctionDepths[scope] = functionDepth;
        end

        local reg = self.registersForVar[scope][id];
        if not reg then
            if potentialId and self.registers[potentialId] ~= self.VAR_REGISTER and potentialId ~= self.POS_REGISTER and potentialId ~= self.RETURN_REGISTER then
                self.registers[potentialId] = self.VAR_REGISTER;
                reg = potentialId;
            else
                reg = self:allocRegister(true);
            end
            self.registersForVar[scope][id] = reg;
        end
        return reg;
    end

    function Compiler:getRegisterVarId(id)
        local varId = self.registerVars[id];
        if not varId then
            varId = Ast.LocalSymbol();
            self.registerVars[id] = varId;
        end
        return varId;
    end

    function Compiler:register(id)
        if id == self.POS_REGISTER then
            return self:pos();
        end

        if id == self.RETURN_REGISTER then
            return self:getReturn();
        end

        if id < MAX_REGS then
            local vid = self:getRegisterVarId(id);
            return Ast.VariableExpression(vid);
        end

        local vid = self:getRegisterVarId(MAX_REGS);
        return Ast.IndexExpression(Ast.VariableExpression(vid), Ast.NumberExpression((id - MAX_REGS) + 1));
    end

    function Compiler:registerList(ids)
        local l = {};
        for i, id in ipairs(ids) do
            table.insert(l, self:register(id));
        end
        return l;
    end

    function Compiler:registerAssignment(id)
        if id == self.POS_REGISTER then
            return self:posAssignment();
        end
        if id == self.RETURN_REGISTER then
            return self:returnAssignment();
        end

        if id < MAX_REGS then
            local vid = self:getRegisterVarId(id);
            return Ast.AssignmentVariable(vid);
        end

        local vid = self:getRegisterVarId(MAX_REGS);
        return Ast.AssignmentIndexing(Ast.VariableExpression(vid), Ast.NumberExpression((id - MAX_REGS) + 1));
    end

    function Compiler:setRegister(id, val, compundArg)
        if(compundArg) then
            return compundArg(self:registerAssignment(id), val);
        end
        return Ast.AssignmentStatement({
            self:registerAssignment(id)
        }, {
            val
        });
    end

    function Compiler:setRegisters(ids, vals)
        local idStats = {};
        for i, id in ipairs(ids) do
            table.insert(idStats, self:registerAssignment(id));
        end

        return Ast.AssignmentStatement(idStats, vals);
    end

    function Compiler:copyRegisters(to, from)
        local idStats = {};
        local vals = {};
        for i, id in ipairs(to) do
            local fromId = from[i];
            if(fromId ~= id) then
                table.insert(idStats, self:registerAssignment(id));
                table.insert(vals, self:register(fromId));
            end
        end

        if(#idStats > 0 and #vals > 0) then
            return Ast.AssignmentStatement(idStats, vals);
        end
    end

    function Compiler:resetRegisters()
        self.registers = {};
    end

    function Compiler:pos()
        return Ast.VariableExpression(self.posVar);
    end

    function Compiler:posAssignment()
        return Ast.AssignmentVariable(self.posVar);
    end

    function Compiler:args()
        return Ast.VariableExpression(self.argsVar);
    end

    function Compiler:unpack()
        return Ast.VariableExpression(self.unpackPackedVar);
    end

    function Compiler:pack(values)
        return Ast.FunctionCallExpression(Ast.VariableExpression(self.packVar), values);
    end

    function Compiler:env()
        return Ast.VariableExpression(self.currentEnvVar);
    end

    function Compiler:functionCall(reg, args)
        local callArgs = {self:register(reg), self:env()};
        for _, arg in ipairs(args) do table.insert(callArgs, arg); end
        return Ast.FunctionCallExpression(Ast.VariableExpression(self.callFunctionVar), callArgs);
    end

    function Compiler:jmp(to)
        return Ast.AssignmentStatement({Ast.AssignmentVariable(self.posVar)},{to});
    end

    function Compiler:setPos(val)
        if not val then
            return Ast.AssignmentStatement({Ast.AssignmentVariable(self.posVar)}, {Ast.NilExpression()});
        end
        return Ast.AssignmentStatement({Ast.AssignmentVariable(self.posVar)}, {Ast.NumberExpression(val) or Ast.NilExpression()});
    end

    function Compiler:setReturn(val)
        return Ast.AssignmentStatement({Ast.AssignmentVariable(self.returnVar)}, {val});
    end

    function Compiler:getReturn()
        return Ast.VariableExpression(self.returnVar);
    end

    function Compiler:returnAssignment()
        return Ast.AssignmentVariable(self.returnVar);
    end

    function Compiler:setUpvalueMember(idExpr, valExpr, compoundConstructor)
        if compoundConstructor then
            return compoundConstructor(Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesTable), idExpr), valExpr);
        end
        return Ast.AssignmentStatement({Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesTable), idExpr)}, {valExpr});
    end

    function Compiler:getUpvalueMember(idExpr)
        return Ast.IndexExpression(Ast.VariableExpression(self.upvaluesTable), idExpr);
    end
end

`,"prometheus.cff.statements.assignment":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- assignment.lua
--
-- This Script contains the statement handler for the AssignmentStatement.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

local function isSideEffectFreeLiteral(expression)
    local kind = expression.kind;
    return kind == AstKind.NilExpression or kind == AstKind.BooleanExpression or
        kind == AstKind.NumberExpression or kind == AstKind.StringExpression;
end

return function(self, statement, funcDepth)
    local exprregs = {};
    local assignmentIndexingRegs = {};
    local function captureTarget(expression)
        local reg = self:compileExpression(expression, funcDepth, 1)[1];
        if self:isVarRegister(reg) then
            local snapshot = self:allocRegister(false);
            self:addStatement(self:copyRegisters({snapshot}, {reg}), {snapshot}, {reg}, false);
            reg = snapshot;
        end
        return reg;
    end

    for i, primaryExpr in ipairs(statement.lhs) do
        if(primaryExpr.kind == AstKind.AssignmentIndexing) then
            -- Later target/RHS evaluation and writes may replace these locals.
            assignmentIndexingRegs [i] = {
                base = captureTarget(primaryExpr.base),
                index = captureTarget(primaryExpr.index),
            };
        end
    end

    for i, expr in ipairs(statement.rhs) do
        if(i == #statement.rhs and #statement.lhs > #statement.rhs) then
            local regs = self:compileExpression(expr, funcDepth, #statement.lhs - #statement.rhs + 1);

            for i, reg in ipairs(regs) do
                if(self:isVarRegister(reg)) then
                    local ro = reg;
                    reg = self:allocRegister(false);
                    self:addStatement(self:copyRegisters({reg}, {ro}), {reg}, {ro}, false);
                end
                table.insert(exprregs, reg);
            end
        else
            if statement.lhs[i] then
                local reg = self:compileExpression(expr, funcDepth, 1)[1];
                if(self:isVarRegister(reg)) then
                    local ro = reg;
                    reg = self:allocRegister(false);
                    self:addStatement(self:copyRegisters({reg}, {ro}), {reg}, {ro}, false);
                end
                table.insert(exprregs, reg);
            else
                -- Lua evaluates every RHS expression, including values that
                -- have no corresponding assignment target.
                if not isSideEffectFreeLiteral(expr) then
                    local reg = self:compileExpression(expr, funcDepth, 1)[1];
                    self:freeRegister(reg, false);
                end
            end
        end
    end

    for i = #statement.lhs, 1, -1 do
        local primaryExpr = statement.lhs[i];
        if primaryExpr.kind == AstKind.AssignmentVariable or primaryExpr.kind == AstKind.AssignmentGlobalVariable then
            if primaryExpr.kind == AstKind.AssignmentGlobalVariable then
                local tmpReg = self:allocRegister(false);
                self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(primaryExpr.name)), {tmpReg}, {}, false);
                self:addStatement(Ast.AssignmentStatement({Ast.AssignmentIndexing(self:env(), self:register(tmpReg))},
                 {self:register(exprregs[i])}), {}, {tmpReg, exprregs[i]}, true);
                self:freeRegister(tmpReg, false);
            else
                if self.scopeFunctionDepths[primaryExpr.scope] == funcDepth then
                    if self:isUpvalue(primaryExpr.scope, primaryExpr.id) then
                        local reg = self:getVarRegister(primaryExpr.scope, primaryExpr.id, funcDepth);
                        self:addStatement(self:setUpvalueMember(self:register(reg), self:register(exprregs[i])), {}, {reg, exprregs[i]}, true);
                    else
                        local reg = self:getVarRegister(primaryExpr.scope, primaryExpr.id, funcDepth, exprregs[i]);
                        if reg ~= exprregs[i] then
                            self:addStatement(self:setRegister(reg, self:register(exprregs[i])), {reg}, {exprregs[i]}, false);
                        end
                    end
                else
                    local upvalId = self:getUpvalueId(primaryExpr.scope, primaryExpr.id);
                    self:addStatement(self:setUpvalueMember(Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(upvalId)), self:register(exprregs[i])), {}, {exprregs[i]}, true);
                end
            end
        elseif primaryExpr.kind == AstKind.AssignmentIndexing then
            local baseReg = assignmentIndexingRegs[i].base;
            local indexReg = assignmentIndexingRegs[i].index;
            self:addStatement(Ast.AssignmentStatement({
                Ast.AssignmentIndexing(self:register(baseReg), self:register(indexReg))
            }, {
                self:register(exprregs[i])
            }), {}, {exprregs[i], baseReg, indexReg}, true);
            self:freeRegister(baseReg, false);
            self:freeRegister(indexReg, false);
        else
            error(string.format("Invalid Assignment lhs: %s", statement.lhs));
        end
        self:freeRegister(exprregs[i], false);
    end
end;
`,"prometheus.cff.statements.break_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- break_statement.lua
--
-- This Script contains the statement handler for the BreakStatement.

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local toFreeVars = {};
    local statScope;
    repeat
        statScope = statScope and statScope.parentScope or statement.scope;
        for id, name in ipairs(statScope.variables) do
            table.insert(toFreeVars, {
                scope = statScope,
                id = id;
            });
        end
    until statScope == statement.loop.body.scope;

    for i, var in pairs(toFreeVars) do
        local varScope, id = var.scope, var.id;
        local varReg = self:getVarRegister(varScope, id, nil, nil);
        if self:isUpvalue(varScope, id) then
            self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.freeUpvalueFunc), {
                self:register(varReg)
            })), {varReg}, {varReg}, false);
        else
            self:addStatement(self:setRegister(varReg, Ast.NilExpression()), {varReg}, {}, false);
        end
    end


    self:addStatement(self:setPos(statement.loop.__final_block.id), {self.POS_REGISTER}, {}, false);
    self.activeBlock.advanceToNextBlock = false;
end;
`,"prometheus.cff.statements.compound":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- compound.lua
--
-- This Script contains the statement handler for the Compound statements (compound add, sub, mul, etc.)

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

local compoundConstructors = {
    [AstKind.CompoundAddStatement] = Ast.CompoundAddStatement,
    [AstKind.CompoundSubStatement] = Ast.CompoundSubStatement,
    [AstKind.CompoundMulStatement] = Ast.CompoundMulStatement,
    [AstKind.CompoundDivStatement] = Ast.CompoundDivStatement,
    [AstKind.CompoundModStatement] = Ast.CompoundModStatement,
    [AstKind.CompoundPowStatement] = Ast.CompoundPowStatement,
    [AstKind.CompoundConcatStatement] = Ast.CompoundConcatStatement,
};

return function(self, statement, funcDepth)
    local compoundConstructor = compoundConstructors[statement.kind];
    if statement.lhs.kind == AstKind.AssignmentIndexing then
        local indexing = statement.lhs;
        local baseReg = self:compileExpression(indexing.base, funcDepth, 1)[1];
        local indexReg = self:compileExpression(indexing.index, funcDepth, 1)[1];
        local valueReg = self:compileExpression(statement.rhs, funcDepth, 1)[1];

        self:addStatement(compoundConstructor(Ast.AssignmentIndexing(self:register(baseReg), self:register(indexReg)), self:register(valueReg)), {}, {baseReg, indexReg, valueReg}, true);
        self:freeRegister(baseReg, false);
        self:freeRegister(indexReg, false);
        self:freeRegister(valueReg, false);
    else
        local valueReg = self:compileExpression(statement.rhs, funcDepth, 1)[1];
        local primaryExpr = statement.lhs;
        if primaryExpr.kind == AstKind.AssignmentGlobalVariable then
            local tmpReg = self:allocRegister(false);
            self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(primaryExpr.name)), {tmpReg}, {}, false);
            self:addStatement(compoundConstructor(Ast.AssignmentIndexing(self:env(), self:register(tmpReg)),
             self:register(valueReg)), {}, {tmpReg, valueReg}, true);
            self:freeRegister(tmpReg, false);
            self:freeRegister(valueReg, false);
        else
            if self.scopeFunctionDepths[primaryExpr.scope] == funcDepth then
                if self:isUpvalue(primaryExpr.scope, primaryExpr.id) then
                    local reg = self:getVarRegister(primaryExpr.scope, primaryExpr.id, funcDepth);
                    self:addStatement(self:setUpvalueMember(self:register(reg), self:register(valueReg), compoundConstructor), {}, {reg, valueReg}, true);
                else
                    local reg = self:getVarRegister(primaryExpr.scope, primaryExpr.id, funcDepth, valueReg);
                    if reg ~= valueReg then
                        self:addStatement(self:setRegister(reg, self:register(valueReg), compoundConstructor), {reg}, {valueReg}, false);
                    end
                end
            else
                local upvalId = self:getUpvalueId(primaryExpr.scope, primaryExpr.id);
                self:addStatement(self:setUpvalueMember(Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(upvalId)), self:register(valueReg), compoundConstructor), {}, {valueReg}, true);
            end
            self:freeRegister(valueReg, false);
        end
    end
end;
`,"prometheus.cff.statements.continue_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- continue_statement.lua
--
-- This Script contains the statement handler for the ContinueStatement.

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local toFreeVars = {};
    local statScope;
    repeat
        statScope = statScope and statScope.parentScope or statement.scope;
        for id, _ in pairs(statScope.variables) do
            table.insert(toFreeVars, {
                scope = statScope,
                id = id;
            });
        end
    until statScope == statement.loop.body.scope;

    for _, var in ipairs(toFreeVars) do
        local varScope, id = var.scope, var.id;
        local varReg = self:getVarRegister(varScope, id, nil, nil);
        if self:isUpvalue(varScope, id) then
            self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.freeUpvalueFunc), {
                self:register(varReg)
            })), {varReg}, {varReg}, false);
        else
            self:addStatement(self:setRegister(varReg, Ast.NilExpression()), {varReg}, {}, false);
        end
    end


    self:addStatement(self:setPos(statement.loop.__start_block.id), {self.POS_REGISTER}, {}, false);
    self.activeBlock.advanceToNextBlock = false;
end;
`,"prometheus.cff.statements.do_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- do_statement.lua
--
-- This Script contains the statement handler for the DoStatement.

return function(self, statement, funcDepth)
    self:compileBlock(statement.body, funcDepth);
end;

`,"prometheus.cff.statements.for_in_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- for_in_statement.lua
--
-- This Script contains the statement handler for the ForInStatement

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local expressionsLength = #statement.expressions;
    local exprregs = {};
    for i, expr in ipairs(statement.expressions) do
        if(i == expressionsLength and expressionsLength < 3) then
            local regs = self:compileExpression(expr, funcDepth, 4 - expressionsLength);
            for i = 1, 4 - expressionsLength do
                table.insert(exprregs, regs[i]);
            end
        else
            if i <= 3 then
                table.insert(exprregs, self:compileExpression(expr, funcDepth, 1)[1])
            else
                self:freeRegister(self:compileExpression(expr, funcDepth, 1)[1], false);
            end
        end
    end

    for i, reg in ipairs(exprregs) do
        if reg and self.registers[reg] ~= self.VAR_REGISTER and reg ~= self.POS_REGISTER and reg ~= self.RETURN_REGISTER then
            self.registers[reg] = self.VAR_REGISTER;
        else
            exprregs[i] = self:allocRegister(true);
            self:addStatement(self:copyRegisters({exprregs[i]}, {reg}), {exprregs[i]}, {reg}, false);
        end
    end

    local checkBlock = self:createBlock();
    local bodyBlock = self:createBlock();
    local finalBlock = self:createBlock();

    statement.__start_block = checkBlock;
    statement.__final_block = finalBlock;

    self:addStatement(self:setPos(checkBlock.id), {self.POS_REGISTER}, {}, false);

    self:setActiveBlock(checkBlock);
    local varRegs = {};
    for i, id in ipairs(statement.ids) do
        varRegs[i] = self:getVarRegister(statement.scope, id, funcDepth)
    end



    -- Keep the control result separate from the visible first loop variable.
    -- Native multiple assignment preserves nils and pads missing results.
    local resultRegs = {exprregs[3]};
    local resultTargets = {self:registerAssignment(exprregs[3])};
    for i = 2, #varRegs do
        resultRegs[i] = varRegs[i];
        resultTargets[i] = self:registerAssignment(varRegs[i]);
    end

    self:addStatement(Ast.AssignmentStatement(resultTargets, {
        Ast.FunctionCallExpression(self:register(exprregs[1]), {
            self:register(exprregs[2]),
            self:register(exprregs[3]),
        })
    }), resultRegs, {exprregs[1], exprregs[2], exprregs[3]}, true);



    self:addStatement(Ast.AssignmentStatement({
        self:posAssignment()
    }, {
        Ast.OrExpression(Ast.AndExpression(self:register(exprregs[3]), Ast.NumberExpression(bodyBlock.id)), Ast.NumberExpression(finalBlock.id))
    }), {self.POS_REGISTER}, {exprregs[3]}, false);

    self:setActiveBlock(bodyBlock);
    self:addStatement(self:copyRegisters({varRegs[1]}, {exprregs[3]}), {varRegs[1]}, {exprregs[3]}, false);

    for i, id in ipairs(statement.ids) do
        if(self:isUpvalue(statement.scope, id)) then
            local varreg = varRegs[i];
            local tmpReg = self:allocRegister(false);
            self:addStatement(self:setRegister(tmpReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {})), {tmpReg}, {}, false);
            self:addStatement(self:setUpvalueMember(self:register(tmpReg), self:register(varreg)), {}, {tmpReg, varreg}, true);
            self:addStatement(self:copyRegisters({varreg}, {tmpReg}), {varreg}, {tmpReg}, false);
            self:freeRegister(tmpReg, false);
        end
    end

    self:compileBlock(statement.body, funcDepth);
    self:addStatement(self:setPos(checkBlock.id), {self.POS_REGISTER}, {}, false);
    self:setActiveBlock(finalBlock);

    for i, _ in ipairs(exprregs) do
        self:freeRegister(exprregs[i], true)
    end
end;
`,"prometheus.cff.statements.for_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- for_statement.lua
--
-- This Script contains the statement handler for the ForStatement

local Ast = require("prometheus.ast");
local util = require("prometheus.util");

return function(self, statement, funcDepth)
    local checkBlock = self:createBlock();
    local innerBlock = self:createBlock();
    local finalBlock = self:createBlock();

    statement.__start_block = checkBlock;
    statement.__final_block = finalBlock;

    local posState = self.registers[self.POS_REGISTER];
    self.registers[self.POS_REGISTER] = self.VAR_REGISTER;

    local initialExprReg = self:compileExpression(statement.initialValue, funcDepth, 1)[1];
    local initialReg = self:allocRegister(false);
    self:addStatement(self:copyRegisters({initialReg}, {initialExprReg}), {initialReg}, {initialExprReg}, false);
    self:freeRegister(initialExprReg);

    local finalExprReg = self:compileExpression(statement.finalValue, funcDepth, 1)[1];
    local finalReg = self:allocRegister(false);
    self:addStatement(self:copyRegisters({finalReg}, {finalExprReg}), {finalReg}, {finalExprReg}, false);
    self:freeRegister(finalExprReg);

    local incrementExprReg = self:compileExpression(statement.incrementBy, funcDepth, 1)[1];
    local incrementReg = self:allocRegister(false);
    self:addStatement(self:copyRegisters({incrementReg}, {incrementExprReg}), {incrementReg}, {incrementExprReg}, false);
    self:freeRegister(incrementExprReg);

    -- Lua evaluates all three expressions before coercing and validating them.
    -- Use captured builtins so replacing globals cannot change loop semantics.
    for _, input in ipairs({
        {initialReg, "initial value"},
        {finalReg, "limit"},
        {incrementReg, "step"},
    }) do
        local reg, name = input[1], input[2];
        self:addStatement(self:setRegister(reg, Ast.OrExpression(
            Ast.FunctionCallExpression(Ast.VariableExpression(self.tonumberVar), {
                self:register(reg),
            }),
            Ast.FunctionCallExpression(Ast.VariableExpression(self.errorVar), {
                Ast.StringExpression("'for' " .. name .. " must be a number"),
            })
        )), {reg}, {reg}, true);
    end

    local tmpReg = self:allocRegister(false);
    self:addStatement(self:setRegister(tmpReg, Ast.NumberExpression(0)), {tmpReg}, {}, false);
    local incrementIsNegReg = self:allocRegister(false);

    local shouldSwap3 = math.random(1, 2) == 2;
    local shuffledRegs4 = shouldSwap3 and {incrementReg, tmpReg} or {tmpReg, incrementReg};
    self:addStatement(self:setRegister(incrementIsNegReg, Ast[shouldSwap3 and "LessThanExpression" or "GreaterThanExpression"](self:register(shuffledRegs4[1]), self:register(shuffledRegs4[2]))), {incrementIsNegReg}, {shuffledRegs4[1], shuffledRegs4[2]}, false);

    self:freeRegister(tmpReg);

    local currentReg = self:allocRegister(true);
    self:addStatement(self:setRegister(currentReg, Ast.SubExpression(self:register(initialReg), self:register(incrementReg))), {currentReg}, {initialReg, incrementReg}, false);
    self:freeRegister(initialReg);

    self:addStatement(self:jmp(Ast.NumberExpression(checkBlock.id)), {self.POS_REGISTER}, {}, false);

    self:setActiveBlock(checkBlock);
    -- x = x + y or x = y + x instead of just x = x + y.
    --> NEW: In an attempt to thwart deobfuscations, despite this being a simple comparison... Shuffling these causes problems for decompilers.
    --> NOTE: This isn't unstable code, I've tested it multiple times.

    local shuffledRegs = util.shuffle({currentReg, incrementReg});
    self:addStatement(self:setRegister(currentReg, Ast.AddExpression(self:register(shuffledRegs[1]), self:register(shuffledRegs[2]))), {currentReg}, {shuffledRegs[1], shuffledRegs[2]}, false);
    local tmpReg1 = self:allocRegister(false);
    local tmpReg2 = self:allocRegister(false);
    self:addStatement(self:setRegister(tmpReg2, Ast.NotExpression(self:register(incrementIsNegReg))), {tmpReg2}, {incrementIsNegReg}, false);

    local shouldSwap = math.random(1, 2) == 2;
    local shuffledRegs2 = shouldSwap and {currentReg, finalReg} or {finalReg, currentReg};
    self:addStatement(self:setRegister(tmpReg1, Ast[shouldSwap and "LessThanOrEqualsExpression" or "GreaterThanOrEqualsExpression"](self:register(shuffledRegs2[1]), self:register(shuffledRegs2[2]))), {tmpReg1}, {shuffledRegs2[1], shuffledRegs2[2]}, false);
    self:addStatement(self:setRegister(tmpReg1, Ast.AndExpression(self:register(tmpReg2), self:register(tmpReg1))), {tmpReg1}, {tmpReg1, tmpReg2}, false);

    local shouldSwap2 = math.random(1, 2) == 2;
    local shuffledRegs3 = shouldSwap2 and {currentReg, finalReg} or {finalReg, currentReg};
    self:addStatement(self:setRegister(tmpReg2, Ast[shouldSwap2 and "GreaterThanOrEqualsExpression" or "LessThanOrEqualsExpression"](self:register(shuffledRegs3[1]), self:register(shuffledRegs3[2]))), {tmpReg2}, {shuffledRegs3[1], shuffledRegs3[2]}, false);

    self:addStatement(self:setRegister(tmpReg2, Ast.AndExpression(self:register(incrementIsNegReg), self:register(tmpReg2))), {tmpReg2}, {tmpReg2, incrementIsNegReg}, false);
    self:addStatement(self:setRegister(tmpReg1, Ast.OrExpression(self:register(tmpReg2), self:register(tmpReg1))), {tmpReg1}, {tmpReg1, tmpReg2}, false);
    self:freeRegister(tmpReg2);
    tmpReg2 = self:compileExpression(Ast.NumberExpression(innerBlock.id), funcDepth, 1)[1];
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.AndExpression(self:register(tmpReg1), self:register(tmpReg2))), {self.POS_REGISTER}, {tmpReg1, tmpReg2}, false);
    self:freeRegister(tmpReg2);
    self:freeRegister(tmpReg1);
    tmpReg2 = self:compileExpression(Ast.NumberExpression(finalBlock.id), funcDepth, 1)[1];
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(self:register(self.POS_REGISTER), self:register(tmpReg2))), {self.POS_REGISTER}, {self.POS_REGISTER, tmpReg2}, false);
    self:freeRegister(tmpReg2);

    self:setActiveBlock(innerBlock);
    self.registers[self.POS_REGISTER] = posState;

    local varReg = self:getVarRegister(statement.scope, statement.id, funcDepth, nil);

    if(self:isUpvalue(statement.scope, statement.id)) then
        self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {})), {varReg}, {}, false);
        self:addStatement(self:setUpvalueMember(self:register(varReg), self:register(currentReg)), {}, {varReg, currentReg}, true);
    else
        self:addStatement(self:setRegister(varReg, self:register(currentReg)), {varReg}, {currentReg}, false);
    end


    self:compileBlock(statement.body, funcDepth);
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(checkBlock.id)), {self.POS_REGISTER}, {}, false);

    -- Loop state is live on the back edge; release it only after exiting.
    self:setActiveBlock(finalBlock);
    self.registers[self.POS_REGISTER] = self.VAR_REGISTER;
    self:freeRegister(finalReg);
    self:freeRegister(incrementIsNegReg);
    self:freeRegister(incrementReg);
    self:freeRegister(currentReg, true);

    self.registers[self.POS_REGISTER] = posState;
end;

`,"prometheus.cff.statements.function_call":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- function_call.lua
--
-- This Script contains the statement handler for the FunctionCallStatement.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, statement, funcDepth)
    local baseReg = self:compileExpression(statement.base, funcDepth, 1)[1];
    local retReg = self:allocRegister(false);
    local regs = {};
    local args = {};

    for i, expr in ipairs(statement.args) do
        if i == #statement.args and (expr.kind == AstKind.FunctionCallExpression or expr.kind == AstKind.PassSelfFunctionCallExpression or expr.kind == AstKind.VarargExpression) then
            local reg = self:compileExpression(expr, funcDepth, self.RETURN_ALL)[1];
            table.insert(args, Ast.FunctionCallExpression(
                self:unpack(),
                {self:register(reg)}));
            table.insert(regs, reg);
        else
            local reg = self:compileExpression(expr, funcDepth, 1)[1];
            local argExpr = self:register(reg);
            table.insert(args, argExpr);
            table.insert(regs, reg);
        end
    end

    self:addStatement(self:setRegister(retReg, self:functionCall(baseReg, args)), {retReg}, {baseReg, unpack(regs)}, true);
    self:freeRegister(baseReg, false);
    self:freeRegister(retReg, false);
    for _, reg in ipairs(regs) do
        self:freeRegister(reg, false);
    end
end;

`,"prometheus.cff.statements.function_declaration":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- function_declaration.lua
--
-- This Script contains the statement handler for the FunctionDeclaration.

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local retReg = self:compileFunction(statement, funcDepth);
    if(#statement.indices > 0) then
        local tblReg;
        if not statement.symbol then
            tblReg = self:allocRegister(false);
            self:addStatement(self:setRegister(tblReg, Ast.StringExpression(statement.name)), {tblReg}, {}, false);
            self:addStatement(self:setRegister(tblReg, Ast.IndexExpression(self:env(), self:register(tblReg))), {tblReg}, {tblReg}, true);
        else
            if self.scopeFunctionDepths[statement.scope] == funcDepth then
                if self:isUpvalue(statement.scope, statement.id) then
                    tblReg = self:allocRegister(false);
                    local reg = self:getVarRegister(statement.scope, statement.id, funcDepth);
                    self:addStatement(self:setRegister(tblReg, self:getUpvalueMember(self:register(reg))), {tblReg}, {reg}, true);
                else
                    tblReg = self:getVarRegister(statement.scope, statement.id, funcDepth, retReg);
                end
            else
                tblReg = self:allocRegister(false);
                local upvalId = self:getUpvalueId(statement.scope, statement.id);
                self:addStatement(self:setRegister(tblReg, self:getUpvalueMember(Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(upvalId)))), {tblReg}, {}, true);
            end
        end

        for i = 1, #statement.indices - 1 do
            local index = statement.indices[i];
            local indexReg = self:compileExpression(Ast.StringExpression(index), funcDepth, 1)[1];
            local tblRegOld = tblReg;
            tblReg = self:allocRegister(false);
            self:addStatement(self:setRegister(tblReg, Ast.IndexExpression(self:register(tblRegOld), self:register(indexReg))), {tblReg}, {tblRegOld, indexReg}, false);
            self:freeRegister(tblRegOld, false);
            self:freeRegister(indexReg, false);
        end

        local index = statement.indices[#statement.indices];
        local indexReg = self:compileExpression(Ast.StringExpression(index), funcDepth, 1)[1];
        self:addStatement(Ast.AssignmentStatement({
            Ast.AssignmentIndexing(self:register(tblReg), self:register(indexReg)),
        }, {
            self:register(retReg),
        }), {}, {tblReg, indexReg, retReg}, true);
        self:freeRegister(indexReg, false);
        self:freeRegister(tblReg, false);
        self:freeRegister(retReg, false);

        return;
    end
    if not statement.symbol then
        local tmpReg = self:allocRegister(false);
        self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(statement.name)), {tmpReg}, {}, false);
        self:addStatement(Ast.AssignmentStatement({Ast.AssignmentIndexing(self:env(), self:register(tmpReg))},
         {self:register(retReg)}), {}, {tmpReg, retReg}, true);
        self:freeRegister(tmpReg, false);
    else
        if self.scopeFunctionDepths[statement.scope] == funcDepth then
            if self:isUpvalue(statement.scope, statement.id) then
                local reg = self:getVarRegister(statement.scope, statement.id, funcDepth);
                self:addStatement(self:setUpvalueMember(self:register(reg), self:register(retReg)), {}, {reg, retReg}, true);
            else
                local reg = self:getVarRegister(statement.scope, statement.id, funcDepth, retReg);
                if reg ~= retReg then
                    self:addStatement(self:setRegister(reg, self:register(retReg)), {reg}, {retReg}, false);
                end
            end
        else
            local upvalId = self:getUpvalueId(statement.scope, statement.id);
            self:addStatement(self:setUpvalueMember(Ast.IndexExpression(Ast.VariableExpression(self.currentUpvaluesVar), Ast.NumberExpression(upvalId)), self:register(retReg)), {}, {retReg}, true);
        end
    end
    self:freeRegister(retReg, false);
end;

`,"prometheus.cff.statements.if_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- if_statement.lua
--
-- This Script contains the statement handler for the IfStatement.

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local conditionReg = self:compileExpression(statement.condition, funcDepth, 1)[1];
    local finalBlock = self:createBlock();

    local nextBlock
    if statement.elsebody or #statement.elseifs > 0 then
        nextBlock = self:createBlock();
    else
        nextBlock = finalBlock;
    end
    local innerBlock = self:createBlock();


    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(innerBlock.id)), Ast.NumberExpression(nextBlock.id))), {self.POS_REGISTER}, {conditionReg}, false);

    self:freeRegister(conditionReg, false);

    self:setActiveBlock(innerBlock);
    self:compileBlock(statement.body, funcDepth);
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);

    for i, eif in ipairs(statement.elseifs) do
        self:setActiveBlock(nextBlock);
        conditionReg = self:compileExpression(eif.condition, funcDepth, 1)[1];
        local innerBlock = self:createBlock();
        if statement.elsebody or i < #statement.elseifs then
            nextBlock = self:createBlock();
        else
            nextBlock = finalBlock;
        end
        self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(innerBlock.id)), Ast.NumberExpression(nextBlock.id))), {self.POS_REGISTER}, {conditionReg}, false);


        self:freeRegister(conditionReg, false);

        self:setActiveBlock(innerBlock);
        self:compileBlock(eif.body, funcDepth);
        self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);
    end

    if statement.elsebody then
        self:setActiveBlock(nextBlock);
        self:compileBlock(statement.elsebody, funcDepth);
        self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(finalBlock.id)), {self.POS_REGISTER}, {}, false);
    end

    self:setActiveBlock(finalBlock);
end;
`,"prometheus.cff.statements.local_function_declaration":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- local_function_declaration.lua
--
-- This Script contains the statement handler for the LocalFunctionDeclaration

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    if(self:isUpvalue(statement.scope, statement.id)) then
        local varReg = self:getVarRegister(statement.scope, statement.id, funcDepth, nil);
        self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {})), {varReg}, {}, false);
        local retReg = self:compileFunction(statement, funcDepth);
        self:addStatement(self:setUpvalueMember(self:register(varReg), self:register(retReg)), {}, {varReg, retReg}, true);
        self:freeRegister(retReg, false);
    else
        local retReg = self:compileFunction(statement, funcDepth);
        local varReg = self:getVarRegister(statement.scope, statement.id, funcDepth, retReg);

        self:addStatement(self:copyRegisters({varReg}, {retReg}), {varReg}, {retReg}, false);
        self:freeRegister(retReg, false);
    end
end;

`,"prometheus.cff.statements.local_variable_declaration":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- local_variable_declaration.lua
--
-- This Script contains the statement handler for the LocalVariableDeclaration

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

local function isSideEffectFreeLiteral(expression)
    local kind = expression.kind;
    return kind == AstKind.NilExpression or kind == AstKind.BooleanExpression or
        kind == AstKind.NumberExpression or kind == AstKind.StringExpression;
end

return function(self, statement, funcDepth)
    local exprregs = {};
    for i, expr in ipairs(statement.expressions) do
        if(i == #statement.expressions and #statement.ids > #statement.expressions) then
            local regs = self:compileExpression(expr, funcDepth, #statement.ids - #statement.expressions + 1);
            for i, reg in ipairs(regs) do
                table.insert(exprregs, reg);
            end
        else
            if statement.ids[i] then
                local reg = self:compileExpression(expr, funcDepth, 1)[1];
                table.insert(exprregs, reg);
            else
                -- Initializers past the declared names are discarded, but
                -- Lua still evaluates them for their effects and errors.
                if not isSideEffectFreeLiteral(expr) then
                    local reg = self:compileExpression(expr, funcDepth, 1)[1];
                    self:freeRegister(reg, false);
                end
            end
        end
    end

    if #exprregs == 0 then
        for _=1, #statement.ids do
            table.insert(exprregs, self:compileExpression(Ast.NilExpression(), funcDepth, 1)[1]);
        end
    end

    for i, id in ipairs(statement.ids) do
        if(exprregs[i]) then
            if(self:isUpvalue(statement.scope, id)) then
                local varreg = self:getVarRegister(statement.scope, id, funcDepth);
                local varReg = self:getVarRegister(statement.scope, id, funcDepth, nil);
                self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.allocUpvalFunction), {})), {varReg}, {}, false);
                self:addStatement(self:setUpvalueMember(self:register(varReg), self:register(exprregs[i])), {}, {varReg, exprregs[i]}, true);
                self:freeRegister(exprregs[i], false);
            else
                local varreg = self:getVarRegister(statement.scope, id, funcDepth, exprregs[i]);
                self:addStatement(self:copyRegisters({varreg}, {exprregs[i]}), {varreg}, {exprregs[i]}, false);
                self:freeRegister(exprregs[i], false);
            end
        end
    end

    if not self.scopeFunctionDepths[statement.scope] then
        self.scopeFunctionDepths[statement.scope] = funcDepth;
    end
end;

`,"prometheus.cff.statements.pass_self_function_call":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- pass_self_function_call.lua
--
-- This Script contains the statement handler for the PassSelfFunctionCallStatement.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, statement, funcDepth)
    local baseReg = self:compileExpression(statement.base, funcDepth, 1)[1];
    local tmpReg = self:allocRegister(false);
    local args = { self:register(baseReg) };
    local regs = { baseReg };

    for i, expr in ipairs(statement.args) do
        if i == #statement.args and (expr.kind == AstKind.FunctionCallExpression or expr.kind == AstKind.PassSelfFunctionCallExpression or expr.kind == AstKind.VarargExpression) then
            local reg = self:compileExpression(expr, funcDepth, self.RETURN_ALL)[1];
            table.insert(args, Ast.FunctionCallExpression(
                self:unpack(),
                {self:register(reg)}));
            table.insert(regs, reg);
        else
            local reg = self:compileExpression(expr, funcDepth, 1)[1];
            table.insert(args, self:register(reg));
            table.insert(regs, reg);
        end
    end
    self:addStatement(self:setRegister(tmpReg, Ast.StringExpression(statement.passSelfFunctionName)), {tmpReg}, {}, false);
    self:addStatement(self:setRegister(tmpReg, Ast.IndexExpression(self:register(baseReg), self:register(tmpReg))), {tmpReg}, {tmpReg, baseReg}, true);

    self:addStatement(self:setRegister(tmpReg, self:functionCall(tmpReg, args)), {tmpReg}, {tmpReg, unpack(regs)}, true);

    self:freeRegister(tmpReg, false);
    for _, reg in ipairs(regs) do
        self:freeRegister(reg, false);
    end
end;

`,"prometheus.cff.statements.repeat_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- repeat_statement.lua
--
-- This Script contains the statement handler for the RepeatStatement.

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local innerBlock = self:createBlock();
    local finalBlock = self:createBlock();
    statement.__start_block = innerBlock;
    statement.__final_block = finalBlock;

    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.NumberExpression(innerBlock.id)), {self.POS_REGISTER}, {}, false);
    self:setActiveBlock(innerBlock);

    for _, stat in ipairs(statement.body.statements) do
        self:compileStatement(stat, funcDepth);
    end;
    local conditionReg = (self:compileExpression(statement.condition, funcDepth, 1))[1];
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(finalBlock.id)), Ast.NumberExpression(innerBlock.id))), { self.POS_REGISTER }, { conditionReg }, false);
    self:freeRegister(conditionReg, false);

    for id, _ in ipairs(statement.body.scope.variables) do
        local varReg = self:getVarRegister(statement.body.scope, id, funcDepth, nil);
        if self:isUpvalue(statement.body.scope, id) then
            self:addStatement(self:setRegister(varReg, Ast.FunctionCallExpression(Ast.VariableExpression(self.freeUpvalueFunc), { self:register(varReg) })), { varReg }, { varReg }, false);
        else
            self:addStatement(self:setRegister(varReg, Ast.NilExpression()), { varReg }, {}, false);
        end;
        self:freeRegister(varReg, true);
    end;

    self:setActiveBlock(finalBlock);
end;
`,"prometheus.cff.statements.return":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- return.lua
--
-- This Script contains the statement handler for the ReturnStatement.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

return function(self, statement, funcDepth)
    local entries = {};
    local regs = {};

    for i, expr in ipairs(statement.args) do
        if i == #statement.args and (expr.kind == AstKind.FunctionCallExpression or expr.kind == AstKind.PassSelfFunctionCallExpression or expr.kind == AstKind.VarargExpression) then
            local reg = self:compileExpression(expr, funcDepth, self.RETURN_ALL)[1];
            table.insert(entries, Ast.FunctionCallExpression(
                self:unpack(),
                {self:register(reg)}));
            table.insert(regs, reg);
        else
            local reg = self:compileExpression(expr, funcDepth, 1)[1];
            table.insert(entries, self:register(reg));
            table.insert(regs, reg);
        end
    end

    self:addStatement(self:setReturn(self:pack(entries)), {self.RETURN_REGISTER}, regs, false);
    for _, reg in ipairs(regs) do
        self:freeRegister(reg, false);
    end
    self:addStatement(self:setPos(nil), {self.POS_REGISTER}, {}, false);
    self.activeBlock.advanceToNextBlock = false;
end;
`,"prometheus.cff.statements.while_statement":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- while_statement.lua
--
-- This Script contains the statement handler for the WhileStatement

local Ast = require("prometheus.ast");

return function(self, statement, funcDepth)
    local innerBlock = self:createBlock();
    local finalBlock = self:createBlock();
    local checkBlock = self:createBlock();

    statement.__start_block = checkBlock;
    statement.__final_block = finalBlock;

    self:addStatement(self:setPos(checkBlock.id), {self.POS_REGISTER}, {}, false);

    self:setActiveBlock(checkBlock);
    local conditionReg = self:compileExpression(statement.condition, funcDepth, 1)[1];
    self:addStatement(self:setRegister(self.POS_REGISTER, Ast.OrExpression(Ast.AndExpression(self:register(conditionReg), Ast.NumberExpression(innerBlock.id)), Ast.NumberExpression(finalBlock.id))), {self.POS_REGISTER}, {conditionReg}, false);
    self:freeRegister(conditionReg, false);

    self:setActiveBlock(innerBlock);
    self:compileBlock(statement.body, funcDepth);
    self:addStatement(self:setPos(checkBlock.id), {self.POS_REGISTER}, {}, false);
    self:setActiveBlock(finalBlock);
end;
`,"prometheus.cff.statements":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- statements.lua
--
-- This Script contains the statement handlers: exports handler table keyed by AstKind.

local Ast = require("prometheus.ast");
local AstKind = Ast.AstKind;

local handlers = {};
local statements = "prometheus.cff.statements.";
local function requireStatement(name)
    return require(statements .. name);
end

handlers[AstKind.ReturnStatement] = requireStatement("return");
handlers[AstKind.LocalVariableDeclaration] = requireStatement("local_variable_declaration");
handlers[AstKind.FunctionCallStatement] = requireStatement("function_call");
handlers[AstKind.PassSelfFunctionCallStatement] = requireStatement("pass_self_function_call");
handlers[AstKind.LocalFunctionDeclaration] = requireStatement("local_function_declaration");
handlers[AstKind.FunctionDeclaration] = requireStatement("function_declaration");
handlers[AstKind.AssignmentStatement] = requireStatement("assignment");
handlers[AstKind.IfStatement] = requireStatement("if_statement");
handlers[AstKind.DoStatement] = requireStatement("do_statement");
handlers[AstKind.WhileStatement] = requireStatement("while_statement");
handlers[AstKind.RepeatStatement] = requireStatement("repeat_statement");
handlers[AstKind.ForStatement] = requireStatement("for_statement");
handlers[AstKind.ForInStatement] = requireStatement("for_in_statement");
handlers[AstKind.BreakStatement] = requireStatement("break_statement");
handlers[AstKind.ContinueStatement] = requireStatement("continue_statement");

-- Compound statements share one handler
local compoundHandler = requireStatement("compound");
handlers[AstKind.CompoundAddStatement] = compoundHandler;
handlers[AstKind.CompoundSubStatement] = compoundHandler;
handlers[AstKind.CompoundMulStatement] = compoundHandler;
handlers[AstKind.CompoundDivStatement] = compoundHandler;
handlers[AstKind.CompoundModStatement] = compoundHandler;
handlers[AstKind.CompoundPowStatement] = compoundHandler;
handlers[AstKind.CompoundConcatStatement] = compoundHandler;

return handlers;

`,"prometheus.cff.strings":`-- Share repeated literals after Cff has introduced its own helper strings.
local Ast = require('prometheus.ast')
local visitast = require('prometheus.visitast')
local shuffle = require('prometheus.util').shuffle
local Source = require('prometheus.source')
local Kind = Ast.AstKind

return function(ast)
    local counts, strings = {}, {}
    visitast(ast, function(node)
        if node.kind == Kind.StringExpression then
            local value = node.value
            counts[value] = (counts[value] or 0) + 1
            if counts[value] == 2 then strings[#strings + 1] = value end
        end
    end)
    if #strings == 0 then return ast end

    shuffle(strings)
    local scope = ast.body.scope
    local pool = Ast.LocalSymbol()
    local generatedSpan = Source.generated('Cff.StringPool')
    local indices, entries = {}, {}
    for i, value in ipairs(strings) do
        indices[value] = i
        entries[i] = Ast.TableEntry(Ast.StringExpression(value))
    end
    -- Track blocks explicitly: strings after a nested function literal still
    -- belong to the enclosing block, regardless of the visitor's last scope.
    local scopes = {}
    visitast(ast, function(node)
        if node.kind == Kind.Block then scopes[#scopes + 1] = node.scope end
    end, function(node)
        if node.kind == Kind.Block then
            scopes[#scopes] = nil
        elseif node.kind == Kind.StringExpression then
            local index = indices[node.value]
            if index then
                return Source.inherit(Ast.IndexExpression(Ast.VariableExpression(pool), Ast.NumberExpression(index)), node)
            end
        end
    end)
    -- Insert only after replacement so each pooled value remains embedded once.
    table.insert(ast.body.statements, 1,
        Source.fill(Ast.LocalVariableDeclaration({pool}, {Ast.TableConstructorExpression(entries)}), generatedSpan))
    return ast
end
`,"prometheus.cff.upvalue":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- upvalue.lua
--
-- This Script contains the upvalue and GC management for the compiler.

local Ast = require("prometheus.ast");
local util = require("prometheus.util");

local unpack = unpack or table.unpack;

return function(Compiler)
    function Compiler:createUpvaluesGcFunc()
        local selfVar = Ast.LocalSymbol();

        local iteratorVar = Ast.LocalSymbol();
        local valueVar = Ast.LocalSymbol();
        return Ast.FunctionLiteralExpression({Ast.VariableExpression(selfVar)}, Ast.Block({
            Ast.LocalVariableDeclaration({iteratorVar, valueVar}, {Ast.NumberExpression(1), Ast.IndexExpression(Ast.VariableExpression(selfVar), Ast.NumberExpression(1))}),
            Ast.WhileStatement(Ast.Block({
                Ast.AssignmentStatement({
                    Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(valueVar)),
                    Ast.AssignmentVariable(iteratorVar),
                }, {
                    Ast.SubExpression(Ast.IndexExpression(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(valueVar)), Ast.NumberExpression(1)),
                    Ast.AddExpression(unpack(util.shuffle{Ast.VariableExpression(iteratorVar), Ast.NumberExpression(1)})),
                }),
                Ast.IfStatement(Ast.EqualsExpression(unpack(util.shuffle{Ast.IndexExpression(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(valueVar)), Ast.NumberExpression(0)})), Ast.Block({
                    Ast.AssignmentStatement({
                        Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(valueVar)),
                        Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesTable), Ast.VariableExpression(valueVar)),
                    }, {
                        Ast.NilExpression(),
                        Ast.NilExpression(),
                    })
                }), {}, nil),
                Ast.AssignmentStatement({
                    Ast.AssignmentVariable(valueVar),
                }, {
                    Ast.IndexExpression(Ast.VariableExpression(selfVar), Ast.VariableExpression(iteratorVar)),
                }),
            }), Ast.VariableExpression(valueVar));
        }));
    end

    function Compiler:createFreeUpvalueFunc()
        local argVar = Ast.LocalSymbol();
        return Ast.FunctionLiteralExpression({Ast.VariableExpression(argVar)}, Ast.Block({
            Ast.AssignmentStatement({
                Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(argVar))
            }, {
                Ast.SubExpression(Ast.IndexExpression(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(argVar)), Ast.NumberExpression(1));
            }),
            Ast.IfStatement(Ast.EqualsExpression(unpack(util.shuffle{Ast.IndexExpression(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(argVar)), Ast.NumberExpression(0)})), Ast.Block({
                Ast.AssignmentStatement({
                    Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(argVar)),
                    Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesTable), Ast.VariableExpression(argVar)),
                }, {
                    Ast.NilExpression(),
                    Ast.NilExpression(),
                })
            }), {}, nil)
        }))
    end

    function Compiler:createUpvaluesProxyFunc()
        local entriesVar = Ast.LocalSymbol();
        local proxyVar = Ast.LocalSymbol();
        local metatableVar = Ast.LocalSymbol();
        local forArg = Ast.LocalSymbol();

        return Ast.FunctionLiteralExpression({Ast.VariableExpression(entriesVar)}, Ast.Block({
            Ast.ForStatement(forArg, Ast.NumberExpression(1), Ast.LenExpression(Ast.VariableExpression(entriesVar)), Ast.NumberExpression(1), Ast.Block({
                Ast.AssignmentStatement({
                    Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.IndexExpression(Ast.VariableExpression(entriesVar), Ast.VariableExpression(forArg)))
                }, {
                    Ast.AddExpression(unpack(util.shuffle{
                        Ast.IndexExpression(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.IndexExpression(Ast.VariableExpression(entriesVar), Ast.VariableExpression(forArg))),
                        Ast.NumberExpression(1),
                    }))
                })
            }));
            Ast.IfStatement(Ast.VariableExpression(self.newproxyVar), Ast.Block({
                Ast.LocalVariableDeclaration({proxyVar}, {
                    Ast.FunctionCallExpression(Ast.VariableExpression(self.newproxyVar), {
                        Ast.BooleanExpression(true)
                    });
                });
                Ast.LocalVariableDeclaration({metatableVar}, {
                    Ast.FunctionCallExpression(Ast.VariableExpression(self.getmetatableVar), {
                        Ast.VariableExpression(proxyVar);
                    });
                });
                Ast.AssignmentStatement({
                    Ast.AssignmentIndexing(Ast.VariableExpression(metatableVar), Ast.StringExpression("__index")),
                    Ast.AssignmentIndexing(Ast.VariableExpression(metatableVar), Ast.StringExpression("__gc")),
                    Ast.AssignmentIndexing(Ast.VariableExpression(metatableVar), Ast.StringExpression("__len")),
                }, {
                    Ast.VariableExpression(entriesVar),
                    Ast.VariableExpression(self.upvaluesGcFunctionVar),
                    Ast.FunctionLiteralExpression({}, Ast.Block({
                        Ast.ReturnStatement({Ast.NumberExpression(self.upvalsProxyLenReturn)})
                    }));
                });
                Ast.ReturnStatement({
                    Ast.VariableExpression(proxyVar)
                })
            }), {}, Ast.Block({
                Ast.ReturnStatement({Ast.FunctionCallExpression(Ast.VariableExpression(self.setmetatableVar), {
                    Ast.TableConstructorExpression({}),
                    Ast.TableConstructorExpression({
                        Ast.KeyedTableEntry(Ast.StringExpression("__gc"), Ast.VariableExpression(self.upvaluesGcFunctionVar)),
                        Ast.KeyedTableEntry(Ast.StringExpression("__index"), Ast.VariableExpression(entriesVar)),
                        Ast.KeyedTableEntry(Ast.StringExpression("__len"), Ast.FunctionLiteralExpression({}, Ast.Block({
                            Ast.ReturnStatement({Ast.NumberExpression(self.upvalsProxyLenReturn)})
                        }))),
                    })
                })})
            }));
        }));
    end

    function Compiler:createAllocUpvalFunction()
        return Ast.FunctionLiteralExpression({}, Ast.Block({
            Ast.AssignmentStatement({
                    Ast.AssignmentVariable(self.currentUpvalId),
                },{
                    Ast.AddExpression(unpack(util.shuffle({
                        Ast.VariableExpression(self.currentUpvalId),
                        Ast.NumberExpression(1),
                    }))),
                }
            ),
            Ast.AssignmentStatement({
                Ast.AssignmentIndexing(Ast.VariableExpression(self.upvaluesReferenceCountsTable), Ast.VariableExpression(self.currentUpvalId)),
            }, {
                Ast.NumberExpression(1),
            }),
            Ast.ReturnStatement({
                Ast.VariableExpression(self.currentUpvalId),
            })
        }));
    end
end

`,"prometheus.enums":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- enums.lua
--
-- This Script provides some enums used by the Obfuscator.

local Enums = {};

local chararray = require("prometheus.util").chararray;

Enums.LuaVersion = {
	LuaU = "LuaU" ,
	Lua51 = "Lua51",
}

Enums.Conventions = {
	[Enums.LuaVersion.Lua51] = {
		Keywords = {
			"and", "break", "do", "else", "elseif",
			"end", "false", "for", "function", "if",
			"in", "local", "nil", "not", "or",
			"repeat", "return", "then", "true", "until", "while"
		},

		SymbolChars = chararray("+-*/%^#=~<>(){}[];:,."),
		MaxSymbolLength = 3,
		Symbols = {
			"+", "-", "*", "/", "%", "^", "#",
			"==", "~=", "<=", ">=", "<", ">", "=",
			"(", ")", "{", "}", "[", "]",
			";", ":", ",", ".", "..", "...",
		},

		IdentChars = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789"),
		NumberChars = chararray("0123456789"),
		HexNumberChars = chararray("0123456789abcdefABCDEF"),
		BinaryNumberChars = {"0", "1"},
		DecimalExponent = {"e", "E"},
		HexadecimalNums = {"x", "X"},
		BinaryNums = {"b", "B"},
		DecimalSeperators = false,

		EscapeSequences = {
			["a"] = "\\a";
			["b"] = "\\b";
			["f"] = "\\f";
			["n"] = "\\n";
			["r"] = "\\r";
			["t"] = "\\t";
			["v"] = "\\v";
			["\\\\"] = "\\\\";
			["\\""] = "\\"";
			["\\'"] = "\\'";
		},
		NumericalEscapes = true,
		EscapeZIgnoreNextWhitespace = true,
		HexEscapes = true,
		UnicodeEscapes = true,
	},
	[Enums.LuaVersion.LuaU] = {
		Keywords = {
			"and", "break", "do", "else", "elseif", "continue",
			"end", "false", "for", "function", "if",
			"in", "local", "nil", "not", "or",
			"repeat", "return", "then", "true", "until", "while"
		},

		SymbolChars = chararray("+-*/%^#=~<>(){}[];:,."),
		MaxSymbolLength = 3,
		Symbols = {
			"+", "-", "*", "/", "%", "^", "#",
			"==", "~=", "<=", ">=", "<", ">", "=",
			"+=", "-=", "/=", "%=", "^=", "..=", "*=",
			"(", ")", "{", "}", "[", "]",
			";", ":", ",", ".", "..", "...",
			"::", "->", "?", "|", "&",
		},

		IdentChars = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789"),
		NumberChars = chararray("0123456789"),
		HexNumberChars = chararray("0123456789abcdefABCDEF"),
		BinaryNumberChars = {"0", "1"},
		DecimalExponent = {"e", "E"},
		HexadecimalNums = {"x", "X"},
		BinaryNums = {"b", "B"},
		DecimalSeperators = {"_"},

		EscapeSequences = {
			["a"] = "\\a";
			["b"] = "\\b";
			["f"] = "\\f";
			["n"] = "\\n";
			["r"] = "\\r";
			["t"] = "\\t";
			["v"] = "\\v";
			["\\\\"] = "\\\\";
			["\\""] = "\\"";
			["\\'"] = "\\'";
		},
		NumericalEscapes = true,
		EscapeZIgnoreNextWhitespace = true,
		HexEscapes = true,
		UnicodeEscapes = true,
	},
}

return Enums;
`,"prometheus.json":`-- Small dependency-free JSON codec for source-map files (Lua 5.1 and Luau).
local util = require('prometheus.util')
local Json = {null = {}}
local arrayMeta = {}
function Json.array(value) return setmetatable(value or {}, arrayMeta) end
function Json.isArray(value) return type(value) == 'table' and getmetatable(value) == arrayMeta end

-- Lua strings can contain arbitrary bytes; JSON strings must contain UTF-8
-- Unicode scalars. Reject overlong sequences, surrogates and code points above
-- U+10FFFF, while leaving valid source text byte-for-byte unchanged.
function Json.isValidUtf8(value)
    if type(value) ~= 'string' then return false end
    local index = value:find('[\\128-\\255]') or #value + 1
    while index <= #value do
        local byte = value:byte(index)
        if byte < 128 then
            index = index + 1
        else
            local length, minimum, maximum = 0, 128, 191
            if byte >= 194 and byte <= 223 then length = 2
            elseif byte >= 224 and byte <= 239 then
                length = 3
                if byte == 224 then minimum = 160 end
                if byte == 237 then maximum = 159 end
            elseif byte >= 240 and byte <= 244 then
                length = 4
                if byte == 240 then minimum = 144 end
                if byte == 244 then maximum = 143 end
            else return false end
            local second = value:byte(index + 1)
            if not second or second < minimum or second > maximum then return false end
            for offset = 2, length - 1 do
                local continuation = value:byte(index + offset)
                if not continuation or continuation < 128 or continuation > 191 then return false end
            end
            index = index + length
        end
    end
    return true
end

local function quote(value)
    assert(Json.isValidUtf8(value), 'Cannot encode JSON string containing invalid UTF-8')
    return '"' .. value:gsub('[%z\\1-\\31\\\\"]', function(char)
        if char == '"' then return '\\\\"' end
        if char == '\\\\' then return '\\\\\\\\' end
        return string.format('\\\\u%04x', char:byte())
    end) .. '"'
end

function Json.encode(value)
    local active = {}
    local function encode(item)
        if item == Json.null then return 'null' end
        local kind = type(item)
        if kind == 'string' then return quote(item) end
        if kind == 'boolean' then return tostring(item) end
        if kind == 'number' then
            assert(item == item and math.abs(item) ~= math.huge, 'Invalid JSON number')
            return string.format('%.17g', item)
        end
        assert(kind == 'table', 'Unsupported JSON value: ' .. kind)
        assert(not active[item], 'Cyclic JSON value')
        active[item] = true
        local parts = {}
        if getmetatable(item) == arrayMeta then
            for i, child in ipairs(item) do parts[i] = encode(child) end
            active[item] = nil
            return '[' .. table.concat(parts, ',') .. ']'
        end
        local keys = {}
        for key in pairs(item) do
            assert(type(key) == 'string', 'JSON object key must be a string')
            keys[#keys + 1] = key
        end
        table.sort(keys)
        for i, key in ipairs(keys) do parts[i] = quote(key) .. ':' .. encode(item[key]) end
        active[item] = nil
        return '{' .. table.concat(parts, ',') .. '}'
    end
    return encode(value)
end

function Json.decode(input)
    assert(type(input) == 'string', 'JSON input must be a string')
    assert(Json.isValidUtf8(input), 'Invalid JSON: invalid UTF-8')
    local index, depth = 1, 0
    local function fail(message) error('Invalid JSON at byte ' .. index .. ': ' .. message, 0) end
    local function whitespace()
        local _, last = input:find('^[ \\t\\r\\n]*', index)
        index = (last or index - 1) + 1
    end
    local escapes = {['"'] = '"', ['\\\\'] = '\\\\', ['/'] = '/', b = '\\b', f = '\\f', n = '\\n', r = '\\r', t = '\\t'}
    local function hex()
        local digits = input:sub(index, index + 3)
        if #digits ~= 4 or not digits:match('^%x%x%x%x$') then fail('invalid Unicode escape') end
        index = index + 4
        return tonumber(digits, 16)
    end
    local function stringValue()
        index = index + 1
        local parts = {}
        while index <= #input do
            local char = input:sub(index, index)
            index = index + 1
            if char == '"' then return table.concat(parts) end
            if char == '\\\\' then
                local escape = input:sub(index, index)
                index = index + 1
                if escape == 'u' then
                    local cp = hex()
                    if cp >= 0xD800 and cp <= 0xDBFF then
                        if input:sub(index, index + 1) ~= '\\\\u' then fail('missing low surrogate') end
                        index = index + 2
                        local low = hex()
                        if low < 0xDC00 or low > 0xDFFF then fail('invalid low surrogate') end
                        cp = 0x10000 + (cp - 0xD800) * 1024 + low - 0xDC00
                    elseif cp >= 0xDC00 and cp <= 0xDFFF then fail('unexpected low surrogate') end
                    parts[#parts + 1] = util.utf8char(cp)
                elseif escapes[escape] then parts[#parts + 1] = escapes[escape]
                else fail('invalid escape') end
            elseif char:byte() < 32 then fail('unescaped control character')
            else parts[#parts + 1] = char end
        end
        fail('unterminated string')
    end
    local parse
    parse = function()
        whitespace()
        depth = depth + 1
        if depth > 256 then fail('nesting too deep') end
        local char = input:sub(index, index)
        local result
        if char == '"' then result = stringValue()
        elseif char == '[' or char == '{' then
            local isArray, closing = char == '[', char == '[' and ']' or '}'
            result = isArray and Json.array() or {}
            index = index + 1
            whitespace()
            if input:sub(index, index) ~= closing then
                while true do
                    local key
                    if not isArray then
                        if input:sub(index, index) ~= '"' then fail('expected object key') end
                        key = stringValue()
                        whitespace()
                        if input:sub(index, index) ~= ':' then fail('expected colon') end
                        index = index + 1
                    else key = #result + 1 end
                    result[key] = parse()
                    whitespace()
                    local delimiter = input:sub(index, index)
                    if delimiter == closing then break end
                    if delimiter ~= ',' then fail('expected comma or ' .. closing) end
                    index = index + 1
                    whitespace()
                end
            end
            index = index + 1
        elseif input:sub(index, index + 3) == 'true' then index = index + 4; result = true
        elseif input:sub(index, index + 4) == 'false' then index = index + 5; result = false
        elseif input:sub(index, index + 3) == 'null' then index = index + 4; result = Json.null
        else
            local start = index
            if char == '-' then index = index + 1 end
            if input:sub(index, index) == '0' then index = index + 1
            else
                local digits = input:match('^[1-9]%d*', index)
                if not digits then fail('expected value') end
                index = index + #digits
            end
            if input:sub(index, index) == '.' then
                index = index + 1
                local digits = input:match('^%d+', index)
                if not digits then fail('expected fractional digits') end
                index = index + #digits
            end
            if input:sub(index, index):match('[eE]') then
                index = index + 1
                if input:sub(index, index):match('[+-]') then index = index + 1 end
                local digits = input:match('^%d+', index)
                if not digits then fail('expected exponent digits') end
                index = index + #digits
            end
            result = tonumber(input:sub(start, index - 1))
            if not result or math.abs(result) == math.huge then fail('invalid number') end
        end
        depth = depth - 1
        return result
    end
    local result = parse()
    whitespace()
    if index <= #input then fail('trailing input') end
    return result
end

return Json
`,"prometheus.namegenerators.Il":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators/il.lua
--
-- This Script provides a function for generation of weird names consisting of I, l and 1

local MIN_CHARACTERS = 5;
local MAX_INITIAL_CHARACTERS = 10;


local util = require("prometheus.util");
local chararray = util.chararray;

local offset = 0;
local VarDigits = chararray("Il1");
local VarStartDigits = chararray("Il");

local function generateName(id, _)
	local name = ''
	id = id + offset;
	local d = id % #VarStartDigits
	id = (id - d) / #VarStartDigits
	name = name..VarStartDigits[d+1]
	while id > 0 do
		local e = id % #VarDigits
		id = (id - e) / #VarDigits
		name = name..VarDigits[e+1]
	end
	return name
end

local function prepare(_)
	util.shuffle(VarDigits);
	util.shuffle(VarStartDigits);
	offset = math.random(3 ^ MIN_CHARACTERS, 3 ^ MAX_INITIAL_CHARACTERS);
end

return {
	generateName = generateName,
	prepare = prepare
};
`,"prometheus.namegenerators.confuse":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators/confuse.lua
--
-- This Script provides a function for generation of confusing variable names

local util = require("prometheus.util");

local varNames = {
    "index",
    "iterator",
    "length",
    "size",
    "key",
    "value",
    "data",
    "count",
    "increment",
    "include",
    "string",
    "number",
    "type",
    "void",
    "int",
    "float",
    "bool",
    "char",
    "double",
    "long",
    "short",
    "unsigned",
    "signed",
    "program",
    "factory",
    "Factory",
    "new",
    "delete",
    "table",
    "array",
    "object",
    "class",
    "arr",
    "obj",
    "cls",
    "dir",
    "directory",
    "isWindows",
    "isLinux",
    "game",
    "roblox",
    "gmod",
    "gsub",
    "gmatch",
    "gfind",
    "onload",
    "load",
    "loadstring",
    "loadfile",
    "dofile",
    "require",
    "parse",
    "byte",
    "code",
    "bytecode",
    "idx",
    "const",
    "loader",
    "loaders",
    "module",
    "export",
    "exports",
    "import",
    "imports",
    "package",
    "packages",
    "_G",
    "math",
    "os",
    "io",
    "write",
    "print",
    "read",
    "readline",
    "readlines",
    "close",
    "flush",
    "open",
    "popen",
    "tmpfile",
    "tmpname",
    "rename",
    "remove",
    "seek",
    "setvbuf",
    "lines",
    "call",
    "apply",
    "raise",
    "pcall",
    "xpcall",
    "coroutine",
    "create",
    "resume",
    "status",
    "wrap",
    "yield",
    "debug",
    "traceback",
    "getinfo",
    "getlocal",
    "setlocal",
    "getupvalue",
    "setupvalue",
    "getuservalue",
    "setuservalue",
    "upvalueid",
    "upvaluejoin",
    "sethook",
    "gethook",
    "hookfunction",
    "hooks",
    "error",
    "setmetatable",
    "getmetatable",
    "rand",
    "randomseed",
    "next",
    "ipairs",
    "hasnext",
    "loadlib",
    "searchpath",
    "oldpath",
    "newpath",
    "path",
    "rawequal",
    "rawset",
    "rawget",
    "rawnew",
    "rawlen",
    "select",
    "tonumber",
    "tostring",
    "assert",
    "collectgarbage",
    "a", "b", "c", "i", "j", "m",
}

local function generateName(id, _)
    local name = {};
    local d = id % #varNames
	id = (id - d) / #varNames
	table.insert(name, varNames[d + 1]);
	while id > 0 do
		local e = id % #varNames
		id = (id - e) / #varNames
		table.insert(name, varNames[e + 1]);
	end
	return table.concat(name, "_");
end

local function prepare(_)
    util.shuffle(varNames);
end

return {
	generateName = generateName,
	prepare = prepare
};
`,"prometheus.namegenerators.mangled":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators/mangled.lua
--
-- This Script provides a function for generation of mangled names


local util = require("prometheus.util");
local chararray = util.chararray;

local VarDigits = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_");
local VarStartDigits = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ");

return function(id, _)
	local name = ''
	local d = id % #VarStartDigits
	id = (id - d) / #VarStartDigits
	name = name..VarStartDigits[d+1]
	while id > 0 do
		local e = id % #VarDigits
		id = (id - e) / #VarDigits
		name = name..VarDigits[e+1]
	end
	return name
end`,"prometheus.namegenerators.mangled_shuffled":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators/mangled_shuffled.lua
--
-- This Script provides a function for generation of mangled names with shuffled character order


local util = require("prometheus.util");
local chararray = util.chararray;

local VarDigits = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_");
local VarStartDigits = chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ");

local function generateName(id, _)
	local name = ''
	local d = id % #VarStartDigits
	id = (id - d) / #VarStartDigits
	name = name..VarStartDigits[d+1]
	while id > 0 do
		local e = id % #VarDigits
		id = (id - e) / #VarDigits
		name = name..VarDigits[e+1]
	end
	return name
end

local function prepare(_)
	util.shuffle(VarDigits);
	util.shuffle(VarStartDigits);
end

return {
	generateName = generateName,
	prepare = prepare
};`,"prometheus.namegenerators.number":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators/number.lua
--
-- This Script provides a function for generation of simple up counting names but with hex numbers

local PREFIX = "_";

return function(id, _)
	return PREFIX .. tostring(id);
end
`,"prometheus.namegenerators":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- namegenerators.lua
--
-- This Script provides a collection of name generators for Prometheus.

return {
	Mangled = require("prometheus.namegenerators.mangled");
	MangledShuffled = require("prometheus.namegenerators.mangled_shuffled");
	Il = require("prometheus.namegenerators.Il");
	Number = require("prometheus.namegenerators.number");
	Confuse = require("prometheus.namegenerators.confuse");
}`,"prometheus.names":`-- Allocate spellings from lexical analysis while preserving symbol identities.
local function renameScope(scope, settings)
    if not scope.isGlobal then
        local forbidden = {}
        for _, keyword in pairs(settings.Keywords) do forbidden[keyword] = true end
        for outer, ids in pairs(scope.variablesFromHigherScopes) do
            for id, count in pairs(ids) do
                if count > 0 then forbidden[outer.variables[id]] = true end
            end
        end
        scope.variablesLookup = {}
        local index, prefix = 0, settings.prefix or ''
        for id, symbol in ipairs(scope.symbols) do
            local original, name = symbol.name
            repeat
                local generated = settings.generateName(index, scope, original)
                name = prefix .. (generated or original)
                index = index + 1
            until not forbidden[name]
            symbol.name, scope.variables[id] = name, name
            scope.variablesLookup[name], forbidden[name] = id, true
        end
    end
    for _, child in ipairs(scope.children) do renameScope(child, settings) end
end

return function(ast, settings)
    assert(ast.bindingAnalysis, 'Name allocation requires binding analysis')
    renameScope(ast.globalScope, settings)
end
`,"prometheus.parser":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- parser.lua
-- Overview:
-- This Script provides a class for parsing of lua code.
-- This Parser is Capable of parsing LuaU and Lua5.1
--
-- Note that when parsing LuaU "continue" is treated as a Keyword, so no variable may be named "continue" even though this would be valid in LuaU
--
-- Settings Object:
-- luaVersion : The LuaVersion of the Script - Currently Supported : Lua51 and LuaU
-- AllowInternalIdentifiers : Skip reserved-prefix warnings for generated code (default false)
--

local Tokenizer = require("prometheus.tokenizer");
local Enums = require("prometheus.enums");
local util = require("prometheus.util");
local Ast = require("prometheus.ast");
local analyzeBindings = require("prometheus.bindinganalysis");
local logger = require("logger");
local Source = require("prometheus.source");

local AstKind = Ast.AstKind;

local LuaVersion = Enums.LuaVersion;
local lookupify = util.lookupify;

local TokenKind = Tokenizer.TokenKind;
local unpack = unpack or table.unpack

-- Transient parser name environments never become part of the AST.
local Bindings = {};
Bindings.__index = Bindings;
function Bindings:new(parent)
	return setmetatable({parent = parent, names = {}}, self);
end
function Bindings:create(name, token)
	if self.names[name] and token then
		logger:warn("Warning at Position " .. tostring(token.line) .. ":" .. tostring(token.linePos)
			.. ', the variable "' .. name .. '" is already defined in that scope');
	end
	return Ast.LocalSymbol(name);
end
function Bindings:enable(symbol)
	self.names[symbol.name] = symbol;
end
function Bindings:declare(name, token)
	local symbol = self:create(name, token);
	self:enable(symbol);
	return symbol;
end
function Bindings:resolve(name)
	local symbol = self.names[name];
	if not symbol and self.parent then return self.parent:resolve(name); end
	return symbol and Ast.VariableExpression(symbol) or Ast.GlobalVariableExpression(name);
end

local Parser = {};

local ASSIGNMENT_NO_WARN_LOOKUP = lookupify{
	AstKind.NilExpression,
	AstKind.FunctionCallExpression,
	AstKind.PassSelfFunctionCallExpression,
	AstKind.VarargExpression
};

local CALLABLE_PREFIX_EXPRESSION_LOOKUP = lookupify{
	AstKind.VariableExpression,
	AstKind.GlobalVariableExpression,
	AstKind.IndexExpression,
	AstKind.FunctionCallExpression,
	AstKind.PassSelfFunctionCallExpression
};

local function generateError(self, message)
	local token;
	if(self.index > self.length) then
		token = self.tokens[self.length];
	elseif(self.index < 1) then
		return "Parsing Error at Position 0:0, " .. message;
	else
		token = self.tokens[self.index];
	end

	return "Parsing Error at Position " .. tostring(token.line) .. ":" .. tostring(token.linePos) .. ", " .. message;
end

local function generateWarning(token, message)
	return "Warning at Position " .. tostring(token.line) .. ":" .. tostring(token.linePos) .. ", " .. message;
end

local function sourceSpan(self, startOffset, endOffset)
	local startLine, startColumn = self.tokenizer:getPosition(startOffset)
	local endLine, endColumn = self.tokenizer:getPosition(endOffset)
	return {
		source = self.sourceRecord,
		startLine = startLine,
		startColumn = startColumn,
		endLine = endLine,
		endColumn = endColumn,
		startOffset = startOffset,
		endOffset = endOffset,
	}
end

local function tokenSpan(self, token)
	if token then return sourceSpan(self, token.startPos, token.endPos) end
end

local function parserRangeSpan(self, firstIndex, lastIndex)
	local first = self.tokens[firstIndex]
	local last = self.tokens[lastIndex]
	local startOffset = first and first.startPos or self.tokenizer.length
	local endOffset = last and last.endPos or startOffset
	if lastIndex < firstIndex then endOffset = startOffset end
	return sourceSpan(self, startOffset, endOffset)
end

local function combinedSpan(self, left, right)
	local a = left and left.sourceSpan
	local b = right and right.sourceSpan
	if a and b then
		return sourceSpan(self, math.min(a.startOffset, b.startOffset), math.max(a.endOffset, b.endOffset))
	elseif a then
		return a
	elseif b then
		return b
	end
end

local function markCombined(self, node, left, right)
	local span = combinedSpan(self, left, right)
	if span then node.sourceSpan = span end
	return node
end

local function markThrough(self, node, left, lastToken)
	local leftSpan = left and left.sourceSpan
	local startOffset = leftSpan and leftSpan.startOffset or (lastToken and lastToken.startPos) or 0
	local endOffset = lastToken and lastToken.endPos or startOffset
	node.sourceSpan = sourceSpan(self, startOffset, endOffset)
	return node
end

function Parser:new(settings)
	local luaVersion = (settings and (settings.luaVersion or settings.LuaVersion)) or LuaVersion.LuaU;
	local parser = {
		luaVersion = luaVersion,
		tokenizer = Tokenizer:new({
			luaVersion = luaVersion,
			AllowInternalIdentifiers = settings and settings.AllowInternalIdentifiers == true,
		}),
		tokens = {};
		length = 0;
		index = 0;
	};

	setmetatable(parser, self);
	self.__index = self;

	return parser;
end

-- Function to peek the n'th token
local function peek(self, n)
	n = n or 0;
	local i = self.index + n + 1;
	if i > self.length then
		return Tokenizer.EOF_TOKEN;
	end
	return self.tokens[i];
end

-- Function to get the next Token
local function get(self)
	local i = self.index + 1;
	if i > self.length then
		error(generateError(self, "Unexpected end of Input"));
	end
	self.index = self.index + 1;
	local tk = self.tokens[i];

	return tk;
end

local function is(self, kind, sourceOrN, n)
	local token = peek(self, n);

	local source = nil;
	if(type(sourceOrN) == "string") then
		source = sourceOrN;
	else
		n = sourceOrN;
	end
	n = n or 0;

	if(token.kind == kind) then
		if(source == nil or token.source == source) then
			return true;
		end
	end

	return false;
end

local function consume(self, kind, source)
	if(is(self, kind, source)) then
		self.index = self.index + 1;
		return true;
	end
	return false;
end

local function expect(self, kind, source)
	if(is(self, kind, source, 0)) then
		return get(self);
	end

	local token = peek(self);
	if self.disableLog then error() end
	if(source) then
		logger:error(generateError(self, string.format("unexpected token <%s> \\"%s\\", expected <%s> \\"%s\\"", token.kind, token.source, kind, source)));
	else
		logger:error(generateError(self, string.format("unexpected token <%s> \\"%s\\", expected <%s>", token.kind, token.source, kind)));
	end
end

-- Parse the given code to an Abstract Syntax Tree
function Parser:parse(code, source)
	local previousDisableLog = self.disableLog
	self.tokenizer:reset()
	self.tokens = {}
	self.index = 0
	self.length = 0
	if type(source) == "string" then
		self.sourceRecord = Source.new(source, code)
	elseif type(source) == "table" then
		self.sourceRecord = source
	else
		self.sourceRecord = Source.internal("snippet", code)
	end

	local ok, ast = pcall(function()
		self.tokenizer:append(code)
		self.tokens = self.tokenizer:scanAll()
		self.length = #self.tokens

		-- Begin transient name lookup at the chunk boundary
		local globalScope = Bindings:new()
		local parsedAst = Ast.TopNode(self:block(globalScope, false))
		-- File Must be Over when Top Node is Fully Parsed
		expect(self, TokenKind.Eof)

		-- The top node covers the complete input, including leading and trailing
		-- whitespace. All child nodes retain their narrower parser spans.
		Source.fill(parsedAst, sourceSpan(self, 0, #code))
		-- Keep direct Parser consumers on the same analyzed AST path as the pipeline.
		analyzeBindings(parsedAst)
		return parsedAst
	end)

	-- Always clear scanner/parser state so a failed parse does not poison reuse.
	self.tokenizer:reset()
	self.tokens = {}
	self.index = 0
	self.length = 0
	self.disableLog = previousDisableLog
	self.sourceRecord = nil
	if not ok then error(ast, 0) end
	return ast
end

-- Parse a Code Block
function Parser:block(parentScope, currentLoop, scope)
	scope = scope or Bindings:new(parentScope);
	local statements = {};

	repeat
		local statement, isTerminatingStatement = self:statement(scope, currentLoop);
		table.insert(statements, statement);
	until isTerminatingStatement or not statement

	-- Consume Eventual Semicolon after terminating return, break or continue
	consume(self, TokenKind.Symbol, ";");

	return Ast.Block(statements);
end

function Parser:statement(scope, currentLoop)
	-- Skip all semicolons before next real statement
	-- NOP statements are therefore ignored
	while(consume(self, TokenKind.Symbol, ";")) do

	end

	-- Break Statement - only valid inside of Loops
	if(consume(self, TokenKind.Keyword, "break")) then
		if(not currentLoop) then
			if self.disableLog then error() end;
			logger:error(generateError(self, "the break Statement is only valid inside of loops"));
		end
		-- Return true as Second value because break must be the last Statement in a block
		return Ast.BreakStatement(currentLoop), true;
	end

	-- Continue Statement - only valid inside of Loops - only valid in LuaU
	if(self.luaVersion == LuaVersion.LuaU and consume(self, TokenKind.Keyword, "continue")) then
		if(not currentLoop) then
			if self.disableLog then error() end;
			logger:error(generateError(self, "the continue Statement is only valid inside of loops"));
		end
		-- Return true as Second value because continue must be the last Statement in a block
		return Ast.ContinueStatement(currentLoop), true;
	end

	-- do ... end Statement
	if(consume(self, TokenKind.Keyword, "do")) then
		local body = self:block(scope, currentLoop);
		expect(self, TokenKind.Keyword, "end");
		return Ast.DoStatement(body);
	end

	-- While Statement
	if(consume(self, TokenKind.Keyword, "while")) then
		local condition = self:expression(scope);
		expect(self, TokenKind.Keyword, "do");
		local stat = Ast.WhileStatement(nil, condition);
		stat.body = self:block(scope, stat);
		expect(self, TokenKind.Keyword, "end");
		return stat;
	end

	-- Repeat Statement
	if(consume(self, TokenKind.Keyword, "repeat")) then
		local repeatScope = Bindings:new(scope);
		local stat = Ast.RepeatStatement(nil, nil);
		stat.body = self:block(nil, stat, repeatScope);
		expect(self, TokenKind.Keyword, "until");
		stat.condition = self:expression(repeatScope);
		return stat;
	end

	-- Return Statement
	if(consume(self, TokenKind.Keyword, "return")) then
		local args = {};
		if(not is(self, TokenKind.Keyword, "end") and not is(self, TokenKind.Keyword, "elseif") and not is(self, TokenKind.Keyword, "else") and not is(self, TokenKind.Symbol, ";") and not is(self, TokenKind.Eof)) then
			args = self:exprList(scope);
		end
		-- Return true as Second value because return must be the last Statement in a block
		return Ast.ReturnStatement(args), true;
	end

	-- If Statement
	if(consume(self, TokenKind.Keyword, "if")) then
		local condition = self:expression(scope);
		expect(self, TokenKind.Keyword, "then");
		local body = self:block(scope, currentLoop);

		local elseifs = {};
		-- Elseifs
		while(consume(self, TokenKind.Keyword, "elseif")) do
			local condition = self:expression(scope);
			expect(self, TokenKind.Keyword, "then");
			local body = self:block(scope, currentLoop);

			table.insert(elseifs, {
				condition = condition,
				body = body,
			});
		end

		local elsebody = nil;
		-- Else
		if(consume(self, TokenKind.Keyword, "else")) then
			elsebody = self:block(scope, currentLoop);
		end

		expect(self, TokenKind.Keyword, "end");

		return Ast.IfStatement(condition, body, elseifs, elsebody);
	end

	-- Function Declaration
	if(consume(self, TokenKind.Keyword, "function")) then
		-- TODO: Parse Function Declaration Name
		local obj = self:funcName(scope);
		local indices = obj.indices;

		local funcScope = Bindings:new(scope);

		expect(self, TokenKind.Symbol, "(");
		local args = self:functionArgList(funcScope);
		expect(self, TokenKind.Symbol, ")");

		if(obj.passSelf) then
			local symbol = funcScope:declare("self", obj.token);
			local selfArgument = Ast.VariableExpression(symbol)
			selfArgument.sourceSpan = tokenSpan(self, obj.token)
			table.insert(args, 1, selfArgument);
		end

		local body = self:block(nil, false, funcScope);
		expect(self, TokenKind.Keyword, "end");

		return Ast.FunctionDeclaration(obj.target, indices, args, body);
	end

	-- Local Function or Variable Declaration
	if(consume(self, TokenKind.Keyword, "local")) then
		-- Local Function Declaration
		if(consume(self, TokenKind.Keyword, "function")) then
			local ident = expect(self, TokenKind.Ident);
			local name = ident.value;

			local symbol = scope:declare(name, ident);
			local funcScope = Bindings:new(scope);

			expect(self, TokenKind.Symbol, "(");
			local args = self:functionArgList(funcScope);
			expect(self, TokenKind.Symbol, ")");

			local body = self:block(nil, false, funcScope);
			expect(self, TokenKind.Keyword, "end");

			return Ast.LocalFunctionDeclaration(symbol, args, body);
		end

		-- Local Variable Declaration
		local symbols = self:nameList(scope);
		local expressions = {};
		if(consume(self, TokenKind.Symbol, "=")) then
			expressions = self:exprList(scope);
		end

		-- Variables can only be reffered to in the next statement, so the symbol's are enabled after the expressions have been parsed
		self:enableNameList(scope, symbols);

		if(#expressions > #symbols) then
			logger:warn(generateWarning(peek(self, -1), string.format("assigning %d values to %d variable" .. ((#symbols > 1 and "s") or ""), #expressions, #symbols)));
		elseif(#symbols > #expressions and #expressions > 0 and not ASSIGNMENT_NO_WARN_LOOKUP[expressions[#expressions].kind]) then
			logger:warn(generateWarning(peek(self, -1), string.format("assigning %d value" .. ((#expressions > 1 and "s") or "") ..
				" to %d variables initializes extra variables with nil, add a nil value to silence", #expressions, #symbols)));
		end
		return Ast.LocalVariableDeclaration(symbols, expressions);
	end

	-- For Statement
	if(consume(self, TokenKind.Keyword, "for")) then
		local forToken = self.tokens[self.index]
		-- Normal for Statement
		if(is(self, TokenKind.Symbol, "=", 1)) then
			local forScope = Bindings:new(scope);

			local ident = expect(self, TokenKind.Ident);
			local symbol = forScope:create(ident.value, ident);

			expect(self, TokenKind.Symbol, "=");
			local initialValue = self:expression(scope);

			expect(self, TokenKind.Symbol, ",");
			local finalValue = self:expression(scope);
			local incrementBy = Ast.NumberExpression(1);
			incrementBy.sourceSpan = tokenSpan(self, forToken)
			if(consume(self, TokenKind.Symbol, ",")) then
				incrementBy = self:expression(scope);
			end

			local stat = Ast.ForStatement(symbol, initialValue, finalValue, incrementBy, nil);
			forScope:enable(symbol);
			expect(self, TokenKind.Keyword, "do");
			stat.body = self:block(nil, stat, forScope);
			expect(self, TokenKind.Keyword, "end");
			return stat;
		end

		-- For ... in ... statement
		local forScope = Bindings:new(scope);

		local symbols = self:nameList(forScope);
		expect(self, TokenKind.Keyword, "in");
		local expressions = self:exprList(scope);
		-- Enable Ids after Expression Parsing so that code like this works:
		--	local z = {10,20}
		--	for y,z in ipairs(z) do
		--		print(y, z);
		-- 	end
		self:enableNameList(forScope, symbols);
		expect(self, TokenKind.Keyword, "do");
		local stat = Ast.ForInStatement(symbols, expressions, nil);
		stat.body = self:block(nil, stat, forScope);
		expect(self, TokenKind.Keyword, "end");

		return stat;
	end

	local expr = self:primaryExpression(scope);
	-- Variable Assignment or Function Call
	if expr then
		-- Function Call Statement
		if(expr.kind == AstKind.FunctionCallExpression) then
			return Ast.FunctionCallStatement(expr.base, expr.args);
		end

		-- Function Call Statement passing self
		if(expr.kind == AstKind.PassSelfFunctionCallExpression) then
			return Ast.PassSelfFunctionCallStatement(expr.base, expr.passSelfFunctionName, expr.args);
		end

		-- Variable Assignment
		if(expr.kind == AstKind.IndexExpression or expr.kind == AstKind.VariableExpression or expr.kind == AstKind.GlobalVariableExpression) then
			if(expr.kind == AstKind.IndexExpression) then
				expr.kind = AstKind.AssignmentIndexing
			end
			if(expr.kind == AstKind.VariableExpression) then
				expr.kind = AstKind.AssignmentVariable
			elseif(expr.kind == AstKind.GlobalVariableExpression) then
				expr.kind = AstKind.AssignmentGlobalVariable
			end

			if(self.luaVersion == LuaVersion.LuaU) then
				-- LuaU Compound Assignment
				if(consume(self, TokenKind.Symbol, "+=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundAddStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "-=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundSubStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "*=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundMulStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "/=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundDivStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "%=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundModStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "^=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundPowStatement(expr, rhs);
				end

				if(consume(self, TokenKind.Symbol, "..=")) then
					local rhs = self:expression(scope);
					return Ast.CompoundConcatStatement(expr, rhs);
				end
			end

			local lhs = {
				expr
			}

			while consume(self, TokenKind.Symbol, ",") do
				expr = self:primaryExpression(scope);

				if(not expr) then
					if self.disableLog then error() end;
					logger:error(generateError(self, string.format("expected a valid assignment statement lhs part but got nil")));
				end

				if(expr.kind == AstKind.IndexExpression or expr.kind == AstKind.VariableExpression or expr.kind == AstKind.GlobalVariableExpression) then
					if(expr.kind == AstKind.IndexExpression) then
						expr.kind = AstKind.AssignmentIndexing
					end
					if(expr.kind == AstKind.VariableExpression) then
						expr.kind = AstKind.AssignmentVariable
					elseif(expr.kind == AstKind.GlobalVariableExpression) then
						expr.kind = AstKind.AssignmentGlobalVariable
					end
					table.insert(lhs, expr);
				else
					if self.disableLog then error() end;
					logger:error(generateError(self, string.format("expected a valid assignment statement lhs part but got <%s>", expr.kind)));
				end
			end

			expect(self, TokenKind.Symbol, "=");

			local rhs = self:exprList(scope);

			return Ast.AssignmentStatement(lhs, rhs);
		end

		if self.disableLog then error() end;
		logger:error(generateError(self, "expressions are not valid statements!"));
	end

	return nil;
end

function Parser:primaryExpression(scope)
	local i = self.index;
	local s = self;
	local previousDisableLog = self.disableLog
	self.disableLog = true;
	local status, val = pcall(self.expressionFunctionCall, self, scope);
	self.disableLog = previousDisableLog;
	if(status) then
		return val;
	else
		self.index = i;
		return nil;
	end
end

-- List of expressions Seperated by a comma
function Parser:exprList(scope)
	local expressions = {
		self:expression(scope)
	};
	while(consume(self, TokenKind.Symbol, ",")) do
		table.insert(expressions, self:expression(scope));
	end
	return expressions;
end

-- list of local variable names
function Parser:nameList(scope)
	local symbols = {};

	local ident = expect(self, TokenKind.Ident);
	local symbol = scope:create(ident.value, ident);
	table.insert(symbols, symbol);

	while(consume(self, TokenKind.Symbol, ",")) do
		ident = expect(self, TokenKind.Ident);
		symbol = scope:create(ident.value, ident);
		table.insert(symbols, symbol);
	end

	return symbols;
end

function Parser:enableNameList(scope, list)
	for i, symbol in ipairs(list) do
		scope:enable(symbol);
	end
end


-- function name
function Parser:funcName(scope)
	local ident = expect(self, TokenKind.Ident);
	local baseName = ident.value;

		local target = scope:resolve(baseName);
		target.sourceSpan = tokenSpan(self, ident);

	local indices = {};
	local passSelf = false;
	while(consume(self, TokenKind.Symbol, ".")) do
		table.insert(indices, expect(self, TokenKind.Ident).value);
	end

	if(consume(self, TokenKind.Symbol, ":")) then
		table.insert(indices, expect(self, TokenKind.Ident).value);
		passSelf = true;
	end

	return {
		target = target,
		indices = indices,
		passSelf = passSelf,
		token = ident,
	};
end

-- Expression
function Parser:expression(scope)
	return self:expressionOr(scope);
end

function Parser:expressionOr(scope)
	local lhs = self:expressionAnd(scope);

	if(consume(self, TokenKind.Keyword, "or")) then
		local rhs = self:expressionOr(scope);
		return markCombined(self, Ast.OrExpression(lhs, rhs, true), lhs, rhs);
	end

	return lhs;
end

function Parser:expressionAnd(scope)
	local lhs = self:expressionComparision(scope);

	if(consume(self, TokenKind.Keyword, "and")) then
		local rhs = self:expressionAnd(scope);
		return markCombined(self, Ast.AndExpression(lhs, rhs, true), lhs, rhs);
	end

	return lhs;
end

function Parser:expressionComparision(scope)
	local curr = self:expressionStrCat(scope);
	repeat
		local found = false;
		if(consume(self, TokenKind.Symbol, "<")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.LessThanExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, ">")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.GreaterThanExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "<=")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.LessThanOrEqualsExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, ">=")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.GreaterThanOrEqualsExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "~=")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.NotEqualsExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "==")) then
			local rhs = self:expressionStrCat(scope);
			curr = markCombined(self, Ast.EqualsExpression(curr, rhs, true), curr, rhs);
			found = true;
		end
	until not found;

	return curr;
end

function Parser:expressionStrCat(scope)
	local lhs = self:expressionAddSub(scope);

	if(consume(self, TokenKind.Symbol, "..")) then
		local rhs = self:expressionStrCat(scope);
		return markCombined(self, Ast.StrCatExpression(lhs, rhs, true), lhs, rhs);
	end

	return lhs;
end

function Parser:expressionAddSub(scope)
	local curr = self:expressionMulDivMod(scope);

	repeat
		local found = false;
		if(consume(self, TokenKind.Symbol, "+")) then
			local rhs = self:expressionMulDivMod(scope);
			curr = markCombined(self, Ast.AddExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "-")) then
			local rhs = self:expressionMulDivMod(scope);
			curr = markCombined(self, Ast.SubExpression(curr, rhs, true), curr, rhs);
			found = true;
		end
	until not found;


	return curr;
end

function Parser:expressionMulDivMod(scope)
	local curr = self:expressionUnary(scope);

	repeat
		local found = false;
		if(consume(self, TokenKind.Symbol, "*")) then
			local rhs = self:expressionUnary(scope);
			curr = markCombined(self, Ast.MulExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "/")) then
			local rhs = self:expressionUnary(scope);
			curr = markCombined(self, Ast.DivExpression(curr, rhs, true), curr, rhs);
			found = true;
		end

		if(consume(self, TokenKind.Symbol, "%")) then
			local rhs = self:expressionUnary(scope);
			curr = markCombined(self, Ast.ModExpression(curr, rhs, true), curr, rhs);
			found = true;
		end
	until not found;

	return curr;
end

function Parser:expressionUnary(scope)
	if(consume(self, TokenKind.Keyword, "not")) then
		local rhs = self:expressionUnary(scope);
		return Ast.NotExpression(rhs, true);
	end

	if(consume(self, TokenKind.Symbol, "#")) then
		local rhs = self:expressionUnary(scope);
		return Ast.LenExpression(rhs, true);
	end

	if(consume(self, TokenKind.Symbol, "-")) then
		local rhs = self:expressionUnary(scope);
		return Ast.NegateExpression(rhs, true);
	end

	return self:expressionPow(scope);
end

function Parser:expressionPow(scope)
	local lhs = self:tableOrFunctionLiteral(scope);

	if(consume(self, TokenKind.Symbol, "^")) then
		-- Allow unary operators on the rhs (e.g. 2 ^ #x, 2 ^ -x) while preserving right-associativity. ~ SpinnySpiwal
		local rhs = self:expressionUnary(scope);
		return markCombined(self, Ast.PowExpression(lhs, rhs, true), lhs, rhs);
	end

	return lhs;
end

-- Table Literals and Function Literals cannot directly be called or indexed
function Parser:tableOrFunctionLiteral(scope)

	if(is(self, TokenKind.Symbol, "{")) then
		return self:tableConstructor(scope);
	end

	if(is(self, TokenKind.Keyword, "function")) then
		return self:expressionFunctionLiteral(scope);
	end

	return self:expressionFunctionCall(scope);
end

function Parser:expressionFunctionLiteral(parentScope)
	local scope = Bindings:new(parentScope);

	expect(self, TokenKind.Keyword, "function");

	expect(self, TokenKind.Symbol, "(");
	local args = self:functionArgList(scope);
	expect(self, TokenKind.Symbol, ")");

	local body = self:block(nil, false, scope);
	expect(self, TokenKind.Keyword, "end");

	return Ast.FunctionLiteralExpression(args, body);
end

function Parser:functionArgList(scope)
	local args = {};
	if(consume(self, TokenKind.Symbol, "...")) then
		local arg = Ast.VarargExpression();
		arg.sourceSpan = tokenSpan(self, self.tokens[self.index]);
		table.insert(args, arg);
		return args;
	end

	if(is(self, TokenKind.Ident)) then
		local ident = get(self);
		local name = ident.value;

		local symbol = scope:declare(name, ident);
		local arg = Ast.VariableExpression(symbol);
		arg.sourceSpan = tokenSpan(self, ident);
		table.insert(args, arg);

		while(consume(self, TokenKind.Symbol, ",")) do
			if(consume(self, TokenKind.Symbol, "...")) then
				local arg = Ast.VarargExpression();
				arg.sourceSpan = tokenSpan(self, self.tokens[self.index]);
				table.insert(args, arg);
				return args;
			end

			ident = get(self);
			name = ident.value;

			symbol = scope:declare(name, ident);
			local arg = Ast.VariableExpression(symbol);
			arg.sourceSpan = tokenSpan(self, ident);
			table.insert(args, arg);
		end
	end

	return args;
end

function Parser:expressionFunctionCall(scope, base)
	base = base or self:expressionIndex(scope);

	if(not (base and (CALLABLE_PREFIX_EXPRESSION_LOOKUP[base.kind] or base.isParenthesizedExpression))) then
		return base;
	end

	-- Normal Function Call
	local args = {};
	if(is(self, TokenKind.String)) then
		local stringToken = get(self)
		args = {
			Ast.StringExpression(stringToken.value),
		};
		args[1].sourceSpan = tokenSpan(self, stringToken)
	elseif(is(self, TokenKind.Symbol, "{")) then
		args = {
			self:tableConstructor(scope),
		};
	elseif(consume(self, TokenKind.Symbol, "(")) then
		if(not is(self, TokenKind.Symbol, ")")) then
			args = self:exprList(scope);
		end
		expect(self, TokenKind.Symbol, ")");
	else
		return base;
	end

	local node = markThrough(self, Ast.FunctionCallExpression(base, args), base, self.tokens[self.index]);

	-- the result of a function call can be indexed
	if(is(self, TokenKind.Symbol, ".") or is(self, TokenKind.Symbol, "[") or is(self, TokenKind.Symbol, ":")) then
		return self:expressionIndex(scope, node);
	end

	-- The result of a function call can be a function that is again called
	if(is(self, TokenKind.Symbol, "(") or is(self, TokenKind.Symbol, "{") or is(self, TokenKind.String)) then
		return self:expressionFunctionCall(scope, node);
	end

	return node;
end

function Parser:expressionIndex(scope, base)
	base = base or self:expressionLiteral(scope);

	-- Parse Indexing Expressions
	while(consume(self, TokenKind.Symbol, "[")) do
		local expr = self:expression(scope);
		expect(self, TokenKind.Symbol, "]");
		base = markThrough(self, Ast.IndexExpression(base, expr), base, self.tokens[self.index]);
	end

	-- Parse Indexing Expressions
	while consume(self, TokenKind.Symbol, ".") do
		local ident = expect(self, TokenKind.Ident);
		local key = Ast.StringExpression(ident.value)
		key.sourceSpan = tokenSpan(self, ident)
		base = markThrough(self, Ast.IndexExpression(base, key), base, ident)

		while(consume(self, TokenKind.Symbol, "[")) do
			local expr = self:expression(scope);
			expect(self, TokenKind.Symbol, "]");
			base = markThrough(self, Ast.IndexExpression(base, expr), base, self.tokens[self.index]);
		end
	end

	-- Function Passing self
	if(consume(self, TokenKind.Symbol, ":")) then
		local passSelfFunctionName = expect(self, TokenKind.Ident).value;
		local args = {};
		if(is(self, TokenKind.String)) then
			local stringToken = get(self)
			args = {
				Ast.StringExpression(stringToken.value),
			};
			args[1].sourceSpan = tokenSpan(self, stringToken)
		elseif(is(self, TokenKind.Symbol, "{")) then
			args = {
				self:tableConstructor(scope),
			};
		else
			expect(self, TokenKind.Symbol, "(");
			if(not is(self, TokenKind.Symbol, ")")) then
				args = self:exprList(scope);
			end
			expect(self, TokenKind.Symbol, ")");
		end

		local node = markThrough(self, Ast.PassSelfFunctionCallExpression(base, passSelfFunctionName, args), base, self.tokens[self.index]);

		-- the result of a function call can be indexed
		if(is(self, TokenKind.Symbol, ".") or is(self, TokenKind.Symbol, "[") or is(self, TokenKind.Symbol, ":")) then
			return self:expressionIndex(scope, node);
		end

		-- The result of a function call can be a function that is again called
		if(is(self, TokenKind.Symbol, "(") or is(self, TokenKind.Symbol, "{") or is(self, TokenKind.String)) then
			return self:expressionFunctionCall(scope, node);
		end

		return node
	end

	-- The result of a function call can be a function that is again called
	if(is(self, TokenKind.Symbol, "(") or is(self, TokenKind.Symbol, "{") or is(self, TokenKind.String)) then
		return self:expressionFunctionCall(scope, base);
	end

	return base;
end

function Parser:expressionLiteral(scope)
	-- () expression
	if(is(self, TokenKind.Symbol, "(")) then
		local open = get(self)
		local expr = self:expression(scope);
		local close = expect(self, TokenKind.Symbol, ")");
		if expr then
			expr.isParenthesizedExpression = true;
			expr.sourceSpan = sourceSpan(self, open.startPos, close.endPos)
		end
		return expr;
	end

	-- String Literal
	if(is(self, TokenKind.String)) then
		return Ast.StringExpression(get(self).value);
	end

	-- Number Literal
	if(is(self, TokenKind.Number)) then
		return Ast.NumberExpression(get(self).value);
	end

	-- True Literal
	if(consume(self, TokenKind.Keyword, "true")) then
		return Ast.BooleanExpression(true);
	end

	-- False Literal
	if(consume(self, TokenKind.Keyword, "false")) then
		return Ast.BooleanExpression(false);
	end

	-- Nil Literal
	if(consume(self, TokenKind.Keyword, "nil")) then
		return Ast.NilExpression();
	end

	-- Vararg Literal
	if(consume(self, TokenKind.Symbol, "...")) then
		return Ast.VarargExpression();
	end

	-- Variable
	if(is(self, TokenKind.Ident)) then
		local ident = get(self);
		local name = ident.value;

		return scope:resolve(name);
	end

	-- IfElse
	if(LuaVersion.LuaU) then
		if(consume(self, TokenKind.Keyword, "if")) then
			local condition = self:expression(scope);
			expect(self, TokenKind.Keyword, "then");
			local true_value = self:expression(scope);

			local elseifs = {}
			while(consume(self, TokenKind.Keyword, "elseif")) do
				local elseif_condition = self:expression(scope);
				expect(self, TokenKind.Keyword, "then");
				local elseif_value = self:expression(scope);

				table.insert(elseifs, {
					condition = elseif_condition,
					value = elseif_value
				});
			end

			expect(self, TokenKind.Keyword, "else");
			local false_value = self:expression(scope);

			return Ast.IfElseExpression(condition, true_value, elseifs, false_value);
		end
	end

	if(self.disableLog) then error() end
	logger:error(generateError(self, "Unexpected Token \\"" .. peek(self).source .. "\\". Expected a Expression!"))
end

function Parser:tableConstructor(scope)
	-- TODO: Parse Table Literals
	local entries = {};

	expect(self, TokenKind.Symbol, "{");

	while (not consume(self, TokenKind.Symbol, "}")) do
		local entryStart = self.index + 1
		if(consume(self, TokenKind.Symbol, "[")) then
			local key = self:expression(scope);
			expect(self, TokenKind.Symbol, "]");
			expect(self, TokenKind.Symbol, "=");
			local value = self:expression(scope);
			local entry = Ast.KeyedTableEntry(key, value)
			entry.sourceSpan = parserRangeSpan(self, entryStart, self.index)
			table.insert(entries, entry);
		elseif(is(self, TokenKind.Ident, 0) and is(self, TokenKind.Symbol, "=", 1)) then
			local ident = get(self)
			local key = Ast.StringExpression(ident.value)
			key.sourceSpan = tokenSpan(self, ident)
			expect(self, TokenKind.Symbol, "=");
			local value = self:expression(scope);
			local entry = Ast.KeyedTableEntry(key, value)
			entry.sourceSpan = parserRangeSpan(self, entryStart, self.index)
			table.insert(entries, entry);
		else
			local value = self:expression(scope);
			local entry = Ast.TableEntry(value)
			entry.sourceSpan = parserRangeSpan(self, entryStart, self.index)
			table.insert(entries, entry);
		end


		if (not consume(self, TokenKind.Symbol, ";") and not consume(self, TokenKind.Symbol, ",") and not is(self, TokenKind.Symbol, "}")) then
			if self.disableLog then error() end
			logger:error(generateError(self, "expected a \\";\\" or a \\",\\""));
		end
	end

	return Ast.TableConstructorExpression(entries);
end

-- Fill each parser method's result with the token range consumed by that
-- production. Recursive productions have already attached narrower spans to
-- their children, and explicit operator/call/index spans below preserve the
-- exact range for nodes assembled from multiple productions.
local spanProductions = {
	"block", "statement", "primaryExpression", "exprList",
	"expression", "expressionOr", "expressionAnd", "expressionComparision",
	"expressionStrCat", "expressionAddSub", "expressionMulDivMod",
	"expressionUnary", "expressionPow", "tableOrFunctionLiteral",
	"expressionFunctionLiteral", "expressionFunctionCall", "expressionIndex",
	"expressionLiteral", "tableConstructor",
}

local function wrapSpanProduction(name)
	local production = Parser[name]
	Parser[name] = function(self, ...)
		local firstIndex = self.index + 1
		if name == "statement" then
			while self.tokens[firstIndex]
				and self.tokens[firstIndex].kind == TokenKind.Symbol
				and self.tokens[firstIndex].source == ";" do
				firstIndex = firstIndex + 1
			end
		end
		local result = {production(self, ...)}
		local node = result[1]
		if type(node) == "table" and AstKind[node.kind] and not node.sourceSpan then
			node.sourceSpan = parserRangeSpan(self, firstIndex, self.index)
		end
		return unpack(result)
	end
end

for _, name in ipairs(spanProductions) do
	wrapSpanProduction(name)
end

return Parser
`,"prometheus.pipeline":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- pipeline.lua
--
-- This Script provides a configurable obfuscation pipeline that can obfuscate code using different modules
-- These modules can simply be added to the pipeline.

local Enums = require("prometheus.enums");
local util = require("prometheus.util");
local Parser = require("prometheus.parser");
local analyzeBindings = require("prometheus.bindinganalysis");
local renameVariables = require("prometheus.names");
local Unparser = require("prometheus.unparser");
local logger = require("logger");
local Source = require("prometheus.source");

local NameGenerators = require("prometheus.namegenerators");

local Steps = require("prometheus.steps");
local LuaVersion = Enums.LuaVersion;

-- On Windows, os.clock can be used. On other systems, os.time must be used for benchmarking.
local isWindows = package and package.config and type(package.config) == "string" and package.config:sub(1,1) == "\\\\";
local function gettime()
	if isWindows then
		return os.clock();
	else
		return os.time();
	end
end

local Pipeline = {
	NameGenerators = NameGenerators;
	Steps = Steps;
	DefaultSettings = {
		LuaVersion = LuaVersion.LuaU; -- The Lua Version to use for the Tokenizer, Parser and Unparser
		PrettyPrint = false; -- Note that Pretty Print is currently not producing Pretty results
		SourceMap = false;
		SourceMapIncludeSources = true;
		Seed = 0; -- The Seed. 0 or below uses the current time as a seed
		VarNamePrefix = ""; -- The Prefix that every variable will start with
	}
}


function Pipeline:new(settings)
	local luaVersion = settings.luaVersion or settings.LuaVersion or Pipeline.DefaultSettings.LuaVersion;
	local conventions = Enums.Conventions[luaVersion];
	if(not conventions) then
		logger:error("The Lua Version \\"" .. luaVersion
			.. "\\" is not recognized by the Tokenizer! Please use one of the following: \\"" .. table.concat(util.keys(Enums.Conventions), "\\",\\"") .. "\\"");
	end

	local prettyPrint = settings.PrettyPrint or Pipeline.DefaultSettings.PrettyPrint;
	local prefix = settings.VarNamePrefix or Pipeline.DefaultSettings.VarNamePrefix;
	local seed = settings.Seed or 0;

	local pipeline = {
		LuaVersion = luaVersion;
		PrettyPrint = prettyPrint;
		SourceMap = settings.SourceMap == true;
		SourceMapIncludeSources = settings.SourceMapIncludeSources ~= false;
		VarNamePrefix = prefix;
		Seed = seed;
		parser = Parser:new({
			LuaVersion = luaVersion;
		});
		unparser = Unparser:new({
			LuaVersion = luaVersion;
			PrettyPrint = prettyPrint;
			SourceMap = settings.SourceMap == true;
			SourceMapIncludeSources = settings.SourceMapIncludeSources ~= false;
			Highlight = settings.Highlight;
		});
		namegenerator = Pipeline.NameGenerators.MangledShuffled;
		conventions = conventions;
		steps = {};
	}

	setmetatable(pipeline, self);
	self.__index = self;

	return pipeline;
end

function Pipeline:fromConfig(config)
	config = config or {};
	local pipeline = Pipeline:new({
		LuaVersion = config.LuaVersion or LuaVersion.Lua51;
		PrettyPrint = config.PrettyPrint or false;
		SourceMap = config.SourceMap == true;
		SourceMapIncludeSources = config.SourceMapIncludeSources ~= false;
		VarNamePrefix = config.VarNamePrefix or "";
		Seed = config.Seed or 0;
	});

	pipeline:setNameGenerator(config.NameGenerator or "MangledShuffled")

	-- Add all Steps defined in Config
	local steps = config.Steps or {};
	for i, step in ipairs(steps) do
		if type(step.Name) ~= "string" then
			logger:error("Step.Name must be a String");
		end
		local constructor = pipeline.Steps[step.Name];
		if not constructor then
			logger:error(string.format("The Step \\"%s\\" was not found!", step.Name));
		end
		pipeline:addStep(constructor:new(step.Settings or {}));
	end

	return pipeline;
end

function Pipeline:addStep(step)
	table.insert(self.steps, step);
end

function Pipeline:resetSteps(_)
	self.steps = {};
end

function Pipeline:getSteps()
	return self.steps;
end

function Pipeline:setOption(name, _)
	assert(false, "TODO");
	if(Pipeline.DefaultSettings[name] ~= nil) then

	else
		logger:error(string.format("\\"%s\\" is not a valid setting"));
	end
end

function Pipeline:setLuaVersion(luaVersion)
	local conventions = Enums.Conventions[luaVersion];
	if(not conventions) then
		logger:error("The Lua Version \\"" .. luaVersion
			.. "\\" is not recognized by the Tokenizer! Please use one of the following: \\"" .. table.concat(util.keys(Enums.Conventions), "\\",\\"") .. "\\"");
	end

	self.parser = Parser:new({
		luaVersion = luaVersion;
	});
	self.unparser = Unparser:new({
		LuaVersion = luaVersion;
		PrettyPrint = self.PrettyPrint;
		SourceMap = self.SourceMap;
		SourceMapIncludeSources = self.SourceMapIncludeSources;
	});
	self.conventions = conventions;
end

function Pipeline:getLuaVersion()
	return self.luaVersion;
end

function Pipeline:setNameGenerator(nameGenerator)
	if(type(nameGenerator) == "string") then
		nameGenerator = Pipeline.NameGenerators[nameGenerator];
	end

	if(type(nameGenerator) == "function" or type(nameGenerator) == "table") then
		self.namegenerator = nameGenerator;
		return;
	else
		logger:error("The Argument to Pipeline:setNameGenerator must be a valid NameGenerator function or function name e.g: \\"mangled\\"")
	end
end

function Pipeline:apply(code, filename)
	local startTime = gettime();
	filename = filename or "Anonymous Script";
	logger:info(string.format("Applying Obfuscation Pipeline to %s ...", filename));

	-- Seed the Random Generator
	if(self.Seed > 0) then
		math.randomseed(self.Seed);
	else
		--> use secure random number generator
		local success, seed = pcall(function()
			if not io or not io.popen then
				error("io.popen is unavailable")
			end
			local handle = io.popen("openssl rand -hex 12")
			if not handle then
				error("Failed to execute openssl")
			end
			local seedStr = handle:read("*a")
			local ok = handle:close()
			if ok == false or ok == nil then
				error("openssl command failed")
			end
			if not seedStr then
				error("Failed to read from openssl")
			end
			seedStr = seedStr:gsub("%s+", "")
			if #seedStr ~= 24 or not seedStr:match("^%x+$") then
				error("Invalid openssl output")
			end

			local seedNum = 0;

			--> NOTE: accumulate modulo 2147483647 so it fits in signed 32-bit integer without double overflow
			for i = 1, #seedStr do
				local char = seedStr:sub(i, i):lower()
				local digit = char:match("%d") and (char:byte() - 48) or (char:byte() - 87)
				seedNum = (seedNum * 16 + digit) % 2147483647
			end

			if seedNum == 0 then
				seedNum = 1
			end

			return seedNum
		end)

		if success then
			math.randomseed(seed)
		else
			logger:warn("OpenSSL is unavailable. Falling back to unix time.");
			local now = (os and os.time) and os.time() or 1
			local clock = (os and os.clock) and math.floor(os.clock() * 1000000) or 0
			local fallback = (now + clock) % 2147483647
			if fallback == 0 then
				fallback = 1
			end
			math.randomseed(fallback)
		end
	end

	logger:info("Parsing ...");
	local parserStartTime = gettime();

	local sourceLen = string.len(code);
	local ast = self.parser:parse(code, filename);

	local parserTimeDiff = gettime() - parserStartTime;
	logger:info(string.format("Parsing Done in %.2f seconds", parserTimeDiff));

	-- User Defined Steps
	for i, step in ipairs(self.steps) do
		local stepStartTime = gettime();
		logger:info(string.format("Applying Step \\"%s\\" ...", step.Name or "Unnamed"));
		local newAst = step:apply(ast, self);
		if type(newAst) == "table" then
			ast = newAst;
		end
		Source.fill(ast, Source.generated(step.Name or 'step'));
		analyzeBindings(ast);
		logger:info(string.format("Step \\"%s\\" Done in %.2f seconds", step.Name or "Unnamed", gettime() - stepStartTime));
	end

	-- Rename Variables Step
	self:renameVariables(ast);

	local map;
	code, map = self:unparse(ast);

	local timeDiff = gettime() - startTime;
	logger:info(string.format("Obfuscation Done in %.2f seconds", timeDiff));

	logger:info(string.format("Generated Code size is %.2f%% of the Source Code size", (string.len(code) / sourceLen)*100))

	return code, map;
end

function Pipeline:unparse(ast)
	local startTime = gettime();
	logger:info("Generating Code ...");

	-- Options can be changed directly by existing programmatic consumers.
	self.unparser.sourceMap = self.SourceMap;
	self.unparser.includeSources = self.SourceMapIncludeSources;
	self.unparser.prettyPrint = self.PrettyPrint;
	local unparsed, map = self.unparser:unparse(ast);

	local timeDiff = gettime() - startTime;
	logger:info(string.format("Code Generation Done in %.2f seconds", timeDiff));

	return unparsed, map;
end

function Pipeline:renameVariables(ast)
	analyzeBindings(ast);
	local startTime = gettime();
	logger:info("Renaming Variables ...");


	local generatorFunction = self.namegenerator or Pipeline.NameGenerators.mangled;
	if(type(generatorFunction) == "table") then
		if (type(generatorFunction.prepare) == "function") then
			generatorFunction.prepare(ast);
		end
		generatorFunction = generatorFunction.generateName;
	end

	if not self.unparser:isValidIdentifier(self.VarNamePrefix) and #self.VarNamePrefix ~= 0 then
		logger:error(string.format("The Prefix \\"%s\\" is not a valid Identifier in %s", self.VarNamePrefix, self.LuaVersion));
	end

	renameVariables(ast, {
		Keywords = self.conventions.Keywords;
		generateName = generatorFunction;
		prefix = self.VarNamePrefix;
	});

	local timeDiff = gettime() - startTime;
	logger:info(string.format("Renaming Done in %.2f seconds", timeDiff));
end

return Pipeline;
`,"prometheus.randomLiterals":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- randomLiterals.lua
--
-- This Script provides a library for creating random literals

local Ast = require("prometheus.ast");
local RandomStrings = require("prometheus.randomStrings");

local RandomLiterals = {};

local function callNameGenerator(generatorFunction, ...)
	if(type(generatorFunction) == "table") then
		generatorFunction = generatorFunction.generateName;
	end
	return generatorFunction(...);
end

function RandomLiterals.String(pipeline)
    return Ast.StringExpression(callNameGenerator(pipeline.namegenerator, math.random(1, 4096)));
end

function RandomLiterals.Dictionary()
    return RandomStrings.randomStringNode(true);
end

function RandomLiterals.Number()
    return Ast.NumberExpression(math.random(-8388608, 8388607));
end

function RandomLiterals.Any(pipeline)
    local type = math.random(1, 3);
    if type == 1 then
        return RandomLiterals.String(pipeline);
    elseif type == 2 then
        return RandomLiterals.Number();
    elseif type == 3 then
        return RandomLiterals.Dictionary();
    end
end


return RandomLiterals;`,"prometheus.randomStrings":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- randomStrings.lua
--
-- This Script provides a library for generating random strings

local Ast = require("prometheus.ast")
local utils = require("prometheus.util")
local charset = utils.chararray("qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM1234567890")

local function randomString(wordsOrLen)
	if type(wordsOrLen) == "table" then
		return wordsOrLen[math.random(1, #wordsOrLen)];
	end

	wordsOrLen = wordsOrLen or math.random(2, 15);
	if wordsOrLen > 0 then
		return randomString(wordsOrLen - 1) .. charset[math.random(1, #charset)]
	else
		return ""
	end
end

local function randomStringNode(wordsOrLen)
	return Ast.StringExpression(randomString(wordsOrLen))
end

return {
	randomString = randomString,
	randomStringNode = randomStringNode,
}
`,"prometheus.source":`-- Source provenance is separate from binding/scope metadata.
local Ast = require('prometheus.ast')
local Source = {}
local counters = {}

function Source.new(path, content, internal)
    return {path = path or 'Anonymous Script', content = content, internal = internal == true}
end

function Source.internal(label, content)
    label = label or 'snippet'
    counters[label] = (counters[label] or 0) + 1
    return Source.new('prometheus-internal://' .. label .. '/' .. counters[label], content, true)
end

function Source.generated(label)
    local source = Source.internal(label, '-- Generated ' .. label .. ' code\\n')
    return {source = source, startLine = 1, startColumn = 1, endLine = 1,
        endColumn = 1, startOffset = 0, endOffset = 0}
end

local fields = {'body', 'statements', 'lhs', 'rhs', 'args', 'expressions', 'entries',
    'key', 'value', 'base', 'index', 'condition', 'true_value', 'false_value',
    'elseifs', 'elsebody', 'initialValue', 'finalValue', 'incrementBy', 'target'}

-- Walk only syntax edges: symbols, scopes, loop backreferences and cached
-- analysis are intentionally excluded. Also descend through elseif records.
function Source.walk(root, callback)
    local seen = {}
    local function walk(node)
        if type(node) ~= 'table' or seen[node] then return end
        seen[node] = true
        if Ast.AstKind[node.kind] then callback(node) end
        for _, field in ipairs(fields) do walk(node[field]) end
        for _, child in ipairs(node) do walk(child) end
    end
    walk(root)
end

function Source.fill(node, span)
    if span then
        Source.walk(node, function(child)
            if not child.sourceSpan then child.sourceSpan = span end
        end)
    end
    return node
end

function Source.inherit(node, original)
    return Source.fill(node, original and original.sourceSpan)
end

function Source.sameLine(a, b)
    return a and b and a.source == b.source and a.startLine == b.startLine
end

return Source
`,"prometheus.sourcemap":`-- Source Map v3 / ECMA-426. Mapping coordinates are zero based on the wire.
local Json = require('prometheus.json')
local logger = require('logger')
local SourceMap = {}
local alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
local digits = {}
for i = 1, #alphabet do digits[alphabet:sub(i, i)] = i - 1 end

local function vlq(value)
    local number = math.abs(value) * 2 + (value < 0 and 1 or 0)
    local out = {}
    repeat
        local digit = number % 32
        number = math.floor(number / 32)
        if number > 0 then digit = digit + 32 end
        out[#out + 1] = alphabet:sub(digit + 1, digit + 1)
    until number == 0
    return table.concat(out)
end

local function decodeSegment(segment)
    local values, value, shift = {}, 0, 0
    for i = 1, #segment do
        local digit = digits[segment:sub(i, i)]
        assert(digit, 'Invalid source map: invalid Base64 VLQ digit')
        value = value + (digit % 32) * 2 ^ shift
        assert(value <= 4294967295 and shift <= 30, 'Invalid source map: VLQ overflow')
        if digit < 32 then
            local negative = value % 2 == 1
            values[#values + 1] = math.floor(value / 2) * (negative and -1 or 1)
            value, shift = 0, 0
        else shift = shift + 5 end
    end
    assert(shift == 0, 'Invalid source map: incomplete VLQ')
    assert(#values == 1 or #values == 4 or #values == 5, 'Invalid source map: segment must have 1, 4 or 5 fields')
    return values
end

function SourceMap.build(origins, count, includeSources)
    local map = {version = 3, sources = Json.array(), names = Json.array(), mappings = ''}
    if includeSources ~= false then map.sourcesContent = Json.array() end
    local ids, lines = {}, {}
    local lastSource, lastLine = 0, 0
    for i = 1, count do
        local origin = origins[i]
        if origin then
            local source = origin.source
            local id = ids[source]
            if not id then
                id = #map.sources + 1
                ids[source] = id
                map.sources[id] = source.path
                if map.sourcesContent then
                    if source.content ~= nil and not Json.isValidUtf8(source.content) then
                        logger:warn('Omitting embedded source content for ' .. source.path .. ': invalid UTF-8')
                        map.sourcesContent[id] = Json.null
                    else map.sourcesContent[id] = source.content or Json.null end
                end
            end
            local originalLine = origin.startLine - 1
            lines[i] = 'A' .. vlq(id - 1 - lastSource) .. vlq(originalLine - lastLine) .. 'A'
            lastSource, lastLine = id - 1, originalLine
        else lines[i] = '' end
    end
    map.mappings = table.concat(lines, ';')
    return map
end

local cache = setmetatable({}, {__mode = 'k'})
local function array(value, label, itemKind)
    assert(type(value) == 'table', 'Invalid source map: ' .. label .. ' must be an array')
    local count = 0
    for index, item in pairs(value) do
        assert(type(index) == 'number' and index >= 1 and index == math.floor(index),
            'Invalid source map: ' .. label .. ' must be an array')
        count = count + 1
        assert(type(item) == itemKind or (label == 'sourcesContent' and item == Json.null),
            'Invalid source map: invalid ' .. label .. ' entry')
    end
    assert(count == #value, 'Invalid source map: ' .. label .. ' must not be sparse')
end

local function validate(map)
    assert(type(map) == 'table' and map.version == 3, 'Invalid source map: expected version 3')
    assert(type(map.sources) == 'table' and type(map.names) == 'table' and type(map.mappings) == 'string',
        'Invalid source map: expected sources, names and mappings')
    array(map.sources, 'sources', 'string')
    array(map.names, 'names', 'string')
    if map.file ~= nil then assert(type(map.file) == 'string', 'Invalid source map: file must be a string') end
    if map.sourceRoot ~= nil then assert(type(map.sourceRoot) == 'string', 'Invalid source map: sourceRoot must be a string') end
    if map.sourcesContent ~= nil then
        assert(type(map.sourcesContent) == 'table' and #map.sourcesContent == #map.sources, 'Invalid source map: sourcesContent must match sources')
        array(map.sourcesContent, 'sourcesContent', 'string')
    end
    local result, sourceIndex, originalLine, originalColumn, nameIndex = {}, 0, 0, 0, 0
    local lineNumber = 0
    for line in (map.mappings .. ';'):gmatch('(.-);') do
        lineNumber = lineNumber + 1
        local generatedColumn = 0
        if line ~= '' then
            for segment in (line .. ','):gmatch('(.-),') do
                local fields = decodeSegment(segment)
                assert(fields[1] >= 0, 'Invalid source map: generated columns must be ordered')
                generatedColumn = generatedColumn + fields[1]
                if #fields > 1 then
                    sourceIndex = sourceIndex + fields[2]
                    originalLine = originalLine + fields[3]
                    originalColumn = originalColumn + fields[4]
                    assert(sourceIndex >= 0 and sourceIndex < #map.sources and originalLine >= 0 and originalColumn >= 0,
                        'Invalid source map: mapping references invalid source or position')
                    if #fields == 5 then
                        nameIndex = nameIndex + fields[5]
                        assert(nameIndex >= 0 and nameIndex < #map.names, 'Invalid source map: invalid name index')
                    end
                    if not result[lineNumber] then
                        local content = map.sourcesContent and map.sourcesContent[sourceIndex + 1]
                        result[lineNumber] = {source = map.sources[sourceIndex + 1], line = originalLine + 1,
                            content = content ~= Json.null and content or nil}
                    end
                end
            end
        end
    end
    cache[map] = result
    return map
end

function SourceMap.encode(map)
    validate(map)
    local function copyArray(items)
        local copy = Json.array()
        for i, item in ipairs(items) do copy[i] = item end
        return copy
    end
    local object = {version = map.version, sources = copyArray(map.sources), names = copyArray(map.names),
        mappings = map.mappings, file = map.file, sourceRoot = map.sourceRoot}
    if map.sourcesContent then object.sourcesContent = copyArray(map.sourcesContent) end
    return Json.encode(object)
end

function SourceMap.decode(text)
    local map = Json.decode(text)
    assert(type(map) == 'table' and Json.isArray(map.sources) and Json.isArray(map.names) and
        (map.sourcesContent == nil or Json.isArray(map.sourcesContent)),
        'Invalid source map: sources, names and sourcesContent must be JSON arrays')
    return validate(map)
end

function SourceMap.lookup(map, generatedLine)
    if not cache[map] then validate(map) end
    return cache[map][generatedLine]
end

return SourceMap
`,"prometheus.sourcemapwriter":`-- Buffer provenance alongside the existing renderer, then emit whole tokens.
-- Private NUL-delimited tags never appear in output: Lua string values are
-- escaped before rendering and cannot collide with these annotations.
local Tokenizer = require('prometheus.tokenizer')
local Source = require('prometheus.source')
local SourceMap = require('prometheus.sourcemap')
local Writer = {}

function Writer.render(tagged, spans, luaVersion, includeSources)
    local parts, runs, stack = {}, {}, {}
    local cursor, offset = 1, 0
    local function append(text)
        if #text == 0 then return end
        parts[#parts + 1] = text
        runs[#runs + 1] = {start = offset, finish = offset + #text, span = stack[#stack]}
        offset = offset + #text
    end
    while true do
        local first, last, id = tagged:find('%z([^%z]*)%z', cursor)
        if not first then append(tagged:sub(cursor)); break end
        append(tagged:sub(cursor, first - 1))
        if id == '/' then
            assert(#stack > 0, 'Unbalanced source annotations')
            stack[#stack] = nil
        else
            local span = spans[tonumber(id)]
            assert(span, 'Invalid source annotation')
            stack[#stack + 1] = span
        end
        cursor = last + 1
    end
    assert(#stack == 0, 'Unbalanced source annotations')
    local text = table.concat(parts)
    local tokenizer = Tokenizer:new({LuaVersion = luaVersion, AllowInternalIdentifiers = true})
    tokenizer:append(text)
    local tokens = tokenizer:scanAll()
    local output, origins = {}, {}
    local line, runIndex, previousEnd, previousSpan, previousToken = 1, 1, 0, nil, nil
    local function emit(fragment, span)
        output[#output + 1] = fragment
        if span and #fragment > 0 and not fragment:match('^[ \\t\\r\\n]*$') then
            origins[line] = origins[line] or span
        end
        for _ in fragment:gmatch('\\n') do
            line = line + 1
            -- Actual multiline tokens retain their origin on continuation lines.
            if span then origins[line] = span end
        end
    end
    for _, token in ipairs(tokens) do
        if token.kind ~= Tokenizer.TokenKind.Eof then
            while runs[runIndex] and runs[runIndex].finish <= token.startPos do runIndex = runIndex + 1 end
            local span = runs[runIndex] and runs[runIndex].span
            -- Lua 5.1 rejects a newline between a callee and its argument '('.
            -- Attribute that delimiter to the callee; the call's closing
            -- delimiter still carries the enclosing operation's source line.
            if token.source == '(' and previousToken and
                (previousToken.kind == Tokenizer.TokenKind.Ident or previousToken.kind == Tokenizer.TokenKind.String or
                 previousToken.source == ')' or previousToken.source == ']' or previousToken.source == '}') then
                span = previousSpan
            end
            local gap = text:sub(previousEnd + 1, token.startPos)
            if previousSpan and span and not Source.sameLine(previousSpan, span) and not gap:find('\\n', 1, true) then
                -- Keep pretty-print indentation; replace only inter-token spacing.
                gap = '\\n' .. gap
            end
            emit(gap)
            emit(text:sub(token.startPos + 1, token.endPos), span)
            previousEnd, previousSpan, previousToken = token.endPos, span, token
        end
    end
    emit(text:sub(previousEnd + 1))
    return table.concat(output), SourceMap.build(origins, line, includeSources)
end

return Writer
`,"prometheus.step":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- step.lua
--
-- This Script provides the base class for Obfuscation Steps

local logger = require("logger");
local util = require("prometheus.util");

local lookupify = util.lookupify;

local Step = {};

Step.SettingsDescriptor = {}

function Step:new(settings)
	local instance = {};
	setmetatable(instance, self);
	self.__index = self;

	if type(settings) ~= "table" then
		settings = {};
	end

	for key, data in pairs(self.SettingsDescriptor) do
		local settingValue = settings[key];
		if settingValue == nil and type(data.aliases) == "table" then
			for _, alias in ipairs(data.aliases) do
				if settings[alias] ~= nil then
					settingValue = settings[alias];
					break;
				end
			end
		end

		if settingValue == nil then
			if data.default == nil then
				logger:error(string.format("The Setting \\"%s\\" was not provided for the Step \\"%s\\"", key, self.Name));
			end
			instance[key] = data.default;
		elseif(data.type == "enum") then
			local lookup = lookupify(data.values);
			if not lookup[settingValue] then
				logger:error(string.format("Invalid value for the Setting \\"%s\\" of the Step \\"%s\\". It must be one of the following: %s", key, self.Name, table.concat(data, ", ")));
			end
			instance[key] = settingValue;
		elseif(type(settingValue) ~= data.type) then
			logger:error(string.format("Invalid value for the Setting \\"%s\\" of the Step \\"%s\\". It must be a %s", key, self.Name, data.type));
		else
			if data.min then
				if  settingValue < data.min then
					logger:error(string.format("Invalid value for the Setting \\"%s\\" of the Step \\"%s\\". It must be at least %d", key, self.Name, data.min));
				end
			end

			if data.max then
				if  settingValue > data.max then
					logger:error(string.format("Invalid value for the Setting \\"%s\\" of the Step \\"%s\\". The biggest allowed value is %d", key, self.Name, data.max));
				end
			end

			instance[key] = settingValue;
		end
	end

	instance:init();

	return instance;
end

function Step:init()
	logger:error("Abstract Steps cannot be Created");
end

function Step:extend()
	local ext = {};
	setmetatable(ext, self);
	self.__index = self;
	return ext;
end

function Step:apply(ast, pipeline)
	logger:error("Abstract Steps cannot be Applied")
end

Step.Name = "Abstract Step";
Step.Description = "Abstract Step";

return Step;
`,"prometheus.steps.AddVararg":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- AddVararg.lua
--
-- This Script provides a Simple Obfuscation Step that wraps the entire Script into a function

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local visitast = require("prometheus.visitast");
local AstKind = Ast.AstKind;
local Source = require("prometheus.source");

local AddVararg = Step:extend();
AddVararg.Description = "This Step Adds Vararg to all Functions";
AddVararg.Name = "Add Vararg";

AddVararg.SettingsDescriptor = {}

function AddVararg:init(_) end

function AddVararg:apply(ast)
	local generatedSpan = Source.generated("AddVararg");
	visitast(ast, nil, function(node)
        if node.kind == AstKind.FunctionDeclaration or node.kind == AstKind.LocalFunctionDeclaration or node.kind == AstKind.FunctionLiteralExpression then
            if #node.args < 1 or node.args[#node.args].kind ~= AstKind.VarargExpression then
				node.args[#node.args + 1] = Source.fill(Ast.VarargExpression(), generatedSpan);
            end
        end
    end)
end

return AddVararg;
`,"prometheus.steps.AntiTamper":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- AntiTamper.lua
--
-- This Script provides an Obfuscation Step, that breaks the script, when someone tries to tamper with it.

local Step = require("prometheus.step")
local RandomStrings = require("prometheus.randomStrings")
local Parser = require("prometheus.parser")
local Enums = require("prometheus.enums")
local logger = require("logger")
local Source = require("prometheus.source")

local AntiTamper = Step:extend()
AntiTamper.Description = "This Step Breaks your Script when it is modified. This is only effective when using the new VM."
AntiTamper.Name = "Anti Tamper"

AntiTamper.SettingsDescriptor = {
	UseDebug = {
		type = "boolean",
		default = true,
		description = "Use debug library. (Recommended, however scripts will not work without debug library.)",
	},
}

local function generateSanityCheck()
	local sanityCheckAnswers = {}
	local sanityPasses = math.random(1, 10)
	for i = 1, sanityPasses do
		sanityCheckAnswers[i] = (math.random(1, 2 ^ 24) % 2 == 1)
	end
	local primaryCheck = RandomStrings.randomString()
	local codeParts = {}
	local function addCode(fmt, ...)
		table.insert(codeParts, string.format(fmt, ...))
	end

	local function generateAssignment(idx)
		local index = math.min(idx, sanityPasses)
		addCode("            valid = %s;\\n", tostring(sanityCheckAnswers[index]))
	end
	local function generateValidation(idx)
		local index = math.min(idx - 1, sanityPasses)
		addCode("            if valid == %s then\\n", tostring(sanityCheckAnswers[index]))
		addCode("            else\\n")
		addCode("                while true do end\\n")
		addCode("            end\\n")
	end

	addCode("do local valid = '%s';", primaryCheck)
	addCode("for i = 0, %d do\\n", sanityPasses)
	for i = 0, sanityPasses do
		if i == 0 then
			addCode("        if i == 0 then\\n")
			addCode("            if valid ~= '%s' then\\n", primaryCheck)
			addCode("                while true do end\\n")
			addCode("            end\\n")
			addCode("            valid = %s;\\n", tostring(sanityCheckAnswers[1]))
		elseif i == 1 then
			addCode("        elseif i == 1 then\\n")
			addCode("            if valid == %s then\\n", tostring(sanityCheckAnswers[1]))
			addCode("            end\\n")
		else
			addCode("        elseif i == %d then\\n", i)

			--[[
                Basically, even iterations are used to assign a new sanity check value,
                and odd iterations are used to validate the previous sanity check value.
            ]]
			if i % 2 == 0 then
				generateAssignment(i)
			else
				generateValidation(i)
			end
		end
	end
	addCode("        end\\n")
	addCode("    end\\n")
	addCode("do valid = true end\\n")
	return table.concat(codeParts)
end

function AntiTamper:init(settings) end

function AntiTamper:apply(ast, pipeline)
	if pipeline.PrettyPrint or pipeline.SourceMap then
		local reason = pipeline.PrettyPrint and "PrettyPrint" or "SourceMap"
		logger:warn(string.format('"%s" cannot be used with %s, ignoring "%s"', self.Name, reason, self.Name))
		return ast
	end
	local code = generateSanityCheck()
	if self.UseDebug then
		local string = RandomStrings.randomString()
		code = code
			.. [[
            -- Anti Beautify
			local sethook = debug and debug.sethook or function() end;
			local allowedLine = nil;
			local called = 0;
			sethook(function(s, line)
				if not line then
					return
				end
				called = called + 1;
				if allowedLine then
					if allowedLine ~= line then
						sethook(error, "l", 5);
					end
				else
					allowedLine = line;
				end
			end, "l", 5);
			(function() end)();
			(function() end)();
			sethook();
			if called < 2 then
				valid = false;
			end
            if called < 2 then
                valid = false;
            end

            -- Anti Function Hook
            local funcs = {pcall, string.char, debug.getinfo, string.dump}
            for i = 1, #funcs do
                if debug.getinfo(funcs[i]).what ~= "C" then
                    valid = false;
                end

                if debug.getupvalue(funcs[i], 1) then
                    valid = false;
                end

                if pcall(string.dump, funcs[i]) then
                    valid = false;
                end
            end

            -- Anti Beautify
            local function getTraceback()
                local str = (function(arg)
                    return debug.traceback(arg)
                end)("]] .. string .. [[");
                return str;
            end

            local traceback = getTraceback();
            valid = valid and traceback:sub(1, traceback:find("\\n") - 1) == "]] .. string .. [[";
            local iter = traceback:gmatch(":(%d*):");
            local v, c = iter(), 1;
            for i in iter do
                valid = valid and i == v;
                c = c + 1;
            end
            valid = valid and c >= 2;
        ]]
    end
    code = code .. [[
    local gmatch = string.gmatch;
    local err = function() error("Tamper Detected!") end;

    local pcallIntact2 = false;
    local pcallIntact = pcall(function()
        pcallIntact2 = true;
    end) and pcallIntact2;

    local random = math.random;
    local tblconcat = table.concat;
    local unpkg = table and table.unpack or unpack;
    local n = random(3, 65);
    local acc1 = 0;
    local acc2 = 0;
    local pcallRet = {pcall(function() local a = ]] .. tostring(math.random(1, 2^24)) .. [[ - "]] .. RandomStrings.randomString() .. [[" ^ ]] .. tostring(math.random(1, 2^24)) .. [[ return "]] .. RandomStrings.randomString() .. [[" / a; end)};
    local origMsg = pcallRet[2];
    local line = tonumber(gmatch(tostring(origMsg), ':(%d*):')());
    for i = 1, n do
        local len = math.random(1, 100);
        local n2 = random(0, 255);
        local pos = random(1, len);
        local shouldErr = random(1, 2) == 1;
        local msg = origMsg:gsub(':(%d*):', ':' .. tostring(random(0, 10000)) .. ':');
        local arr = {pcall(function()
            if random(1, 2) == 1 or i == n then
                local line2 = tonumber(gmatch(tostring(({pcall(function() local a = ]] .. tostring(math.random(1, 2^24)) .. [[ - "]] .. RandomStrings.randomString() .. [[" ^ ]] .. tostring(math.random(1, 2^24)) .. [[ return "]] .. RandomStrings.randomString() .. [[" / a; end)})[2]), ':(%d*):')());
                valid = valid and line == line2;
            end
            if shouldErr then
                error(msg, 0);
            end
            local arr = {};
            for i = 1, len do
                arr[i] = random(0, 255);
            end
            arr[pos] = n2;
            return unpkg(arr);
        end)};
        if shouldErr then
            valid = valid and arr[1] == false and arr[2] == msg;
        else
            valid = valid and arr[1];
            acc1 = (acc1 + arr[pos + 1]) % 256;
            acc2 = (acc2 + n2) % 256;
        end
    end
    valid = valid and acc1 == acc2;

    if valid then else
        repeat
            return (function()
                while true do
                    l1, l2 = l2, l1;
                    err();
                end
            end)();
        until true;
        while true do
            l2 = random(1, 6);
            if l2 > 2 then
                l2 = tostring(l1);
            else
                l1 = l2;
            end
        end
        return;
    end
end

    -- Anti Function Arg Hook
    local obj = setmetatable({}, {
        __tostring = err,
    });
    obj[math.random(1, 100)] = obj;
    (function() end)(obj);

    repeat until valid;
    ]]

	local parsed = Parser:new({LuaVersion = Enums.LuaVersion.Lua51}):parse(code, Source.internal("AntiTamper", code));
    local doStat = parsed.body.statements[1];
    table.insert(ast.body.statements, 1, doStat);

    return ast;
end

return AntiTamper;
`,"prometheus.steps.Cff":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- Cff.lua
--
-- Compile the script into Lua statements executed by a randomized block dispatcher.

local Step = require("prometheus.step");
local Compiler = require("prometheus.cff.compiler");
local flattenVm = require("prometheus.vm.flatten");
local shareStrings = require("prometheus.cff.strings");

local Cff = Step:extend();
Cff.Description = "Flattens control flow into Lua statements executed by a randomized block dispatcher.";
Cff.Name = "Cff";

Cff.SettingsDescriptor = {
    ExcludeVm = {type = "boolean", default = false},
}

function Cff:init(_) end

function Cff:apply(ast, pipeline)
    if self.ExcludeVm and ast.vmRuntime then
        local compiler = Compiler:new();
        compiler.sourceMap = pipeline and pipeline.SourceMap;
        compiler.nativeExpressions = {[ast.vmRuntime] = true};
        if ast.vmData then compiler.nativeExpressions[ast.vmData] = true; end
        local flattened = compiler:compile(ast);
        flattened.vmRuntime = compiler.nativeResults[ast.vmRuntime];
        flattened.vmData = compiler.nativeResults[ast.vmData];
        return shareStrings(flattened);
    end
    if ast.vmRuntime then
        local flattened = flattenVm(ast);
        if flattened then return shareStrings(flattened); end
    end
	local compiler = Compiler:new();
    compiler.sourceMap = pipeline and pipeline.SourceMap;

    return shareStrings(compiler:compile(ast));
end

return Cff;
`,"prometheus.steps.ConstantArray":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- ConstantArray.lua
--
-- This Script provides a Simple Obfuscation Step that wraps the entire Script into a function

-- TODO: Wrapper Functions
-- TODO: Proxy Object for indexing: e.g: ARR[X] becomes ARR + X

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local visitast = require("prometheus.visitast");
local util = require("prometheus.util")
local Parser = require("prometheus.parser");
local enums = require("prometheus.enums")
local Source = require("prometheus.source")

local LuaVersion = enums.LuaVersion;
local AstKind = Ast.AstKind;

local ConstantArray = Step:extend();
ConstantArray.Description = "This Step will Extract all Constants and put them into an Array at the beginning of the script";
ConstantArray.Name = "Constant Array";

ConstantArray.SettingsDescriptor = {
	Threshold = {
		name = "Threshold",
		description = "The relative amount of nodes that will be affected",
		type = "number",
		default = 1,
		min = 0,
		max = 1,
		aliases = { "Treshold" },
	},
	StringsOnly = {
		name = "StringsOnly",
		description = "Wether to only Extract Strings",
		type = "boolean",
		default = false,
	},
	Shuffle = {
		name = "Shuffle",
		description = "Wether to shuffle the order of Elements in the Array",
		type = "boolean",
		default = true,
	},
	Rotate = {
		name = "Rotate",
		description = "Wether to rotate the String Array by a specific (random) amount. This will be undone on runtime.",
		type = "boolean",
		default = true,
	},
	LocalWrapperThreshold = {
		name = "LocalWrapperThreshold",
		description = "The relative amount of nodes functions, that will get local wrappers",
		type = "number",
		default = 1,
		min = 0,
		max = 1,
		aliases = { "LocalWrapperTreshold" },
	},
	LocalWrapperCount = {
		name = "LocalWrapperCount",
		description = "The number of Local wrapper Functions per scope. This only applies if LocalWrapperThreshold is greater than 0",
		type = "number",
		min = 0,
		max = 512,
		default = 0,
	},
	LocalWrapperArgCount = {
		name = "LocalWrapperArgCount",
		description = "The number of Arguments to the Local wrapper Functions",
		type = "number",
		min = 1,
		default = 10,
		max = 200,
	};
	MaxWrapperOffset = {
		name = "MaxWrapperOffset",
		description = "The Max Offset for the Wrapper Functions",
		type = "number",
		min = 0,
		default = 65535,
	};
	Encoding = {
		name = "Encoding",
		description = "The Encoding to use for the Strings",
		type = "enum",
		default = "mixed",
		values = {
			"none",
			"base64",
			"base85",
			"mixed",
		},
	}
}

local prefix_0, prefix_1;
local function initPrefixes()
	local charset = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@£$%^&*()_+-=[]{}|:;<>,./?";
	repeat
		local a, b = math.random(1, #charset), math.random(1, #charset);
		prefix_0 = charset:sub(a, a);
		prefix_1 = charset:sub(b, b);
	until prefix_0 ~= prefix_1
end

local function callNameGenerator(generatorFunction, ...)
	if(type(generatorFunction) == "table") then
		generatorFunction = generatorFunction.generateName;
	end
	return generatorFunction(...);
end

function ConstantArray:init(_) end

function ConstantArray:createArray()
	local entries = {};
	for i, v in ipairs(self.constants) do
		if type(v) == "string" then
			v = self:encode(v);
		end
		entries[i] = Ast.TableEntry(Ast.ConstantNode(v));
	end
	return Source.fill(Ast.TableConstructorExpression(entries), self.generatedSpan);
end

function ConstantArray:indexing(index, data)
	if self.LocalWrapperCount > 0 and data.functionData.local_wrappers then
		local wrappers = data.functionData.local_wrappers;
		local wrapper = wrappers[math.random(#wrappers)];

		local args = {};
		local ofs = index - self.wrapperOffset - wrapper.offset;
		for i = 1, self.LocalWrapperArgCount, 1 do
			if i == wrapper.arg then
				args[i] = Ast.NumberExpression(ofs);
			else
				args[i] = Ast.NumberExpression(math.random(ofs - 1024, ofs + 1024));
			end
		end

		return Ast.FunctionCallExpression(Ast.IndexExpression(
			Ast.VariableExpression(wrappers.symbol),
			Ast.StringExpression(wrapper.index)
		), args);
	else
		return Ast.FunctionCallExpression(Ast.VariableExpression(self.wrapperSymbol), {
			Ast.NumberExpression(index - self.wrapperOffset);
		});
	end
end

function ConstantArray:getConstant(value, data)
	if(self.lookup[value]) then
		return self:indexing(self.lookup[value], data)
	end
	local idx = #self.constants + 1;
	self.constants[idx] = value;
	self.lookup[value] = idx;
	return self:indexing(idx, data);
end

function ConstantArray:addConstant(value)
	if(self.lookup[value]) then
		return
	end
	local idx = #self.constants + 1;
	self.constants[idx] = value;
	self.lookup[value] = idx;
end

local function reverse(t, i, j)
	while i < j do
	  t[i], t[j] = t[j], t[i]
	  i, j = i+1, j-1
	end
end

local function rotate(t, d, n)
	n = n or #t
	d = (d or 1) % n
	reverse(t, 1, n)
	reverse(t, 1, d)
	reverse(t, d+1, n)
end

local rotateCode = [=[
	for i, v in ipairs({{1, LEN}, {1, SHIFT}, {SHIFT + 1, LEN}}) do
		while v[1] < v[2] do
			ARR[v[1]], ARR[v[2]], v[1], v[2] = ARR[v[2]], ARR[v[1]], v[1] + 1, v[2] - 1
		end
	end
]=];

function ConstantArray:addRotateCode(ast, shift)
	local parser = Parser:new({
		LuaVersion = LuaVersion.Lua51;
	});

	local code = string.gsub(string.gsub(rotateCode, "SHIFT", tostring(shift)), "LEN", tostring(#self.constants));
	local newAst = parser:parse(code, Source.internal("ConstantArray.Rotate", code));
	local forStat = newAst.body.statements[1];
	visitast(newAst, nil, function(node, data)
		if node.name == "ARR" then
			if node.kind == AstKind.AssignmentGlobalVariable then
				return Source.inherit(Ast.AssignmentVariable(self.arrSymbol), node);
			elseif node.kind == AstKind.GlobalVariableExpression then
				return Source.inherit(Ast.VariableExpression(self.arrSymbol), node);
			end
		end
	end)

	table.insert(ast.body.statements, 1, forStat);
end

function ConstantArray:addDecodeCode(ast)
	if self.Encoding == "base64" then
		local base64DecodeCode = [[
	do ]] .. table.concat(util.shuffle{
		"local lookup = LOOKUP_TABLE;",
		"local len = string.len;",
		"local sub = string.sub;",
		"local floor = math.floor;",
		"local strchar = string.char;",
		"local insert = table.insert;",
		"local concat = table.concat;",
		"local type = type;",
		"local arr = ARR;",
	}) .. [[
		for i = 1, #arr do
			local data = arr[i];
			if type(data) == "string" then
				local length = len(data)
				local parts = {}
				local index = 1
				local value = 0
				local count = 0
				while index <= length do
					local char = sub(data, index, index)
					local code = lookup[char]
					if code then
						value = value + code * (64 ^ (3 - count))
						count = count + 1
						if count == 4 then
							count = 0
							local c1 = floor(value / 65536)
							local c2 = floor(value % 65536 / 256)
							local c3 = value % 256
							insert(parts, strchar(c1, c2, c3))
							value = 0
						end
					elseif char == "=" then
						insert(parts, strchar(floor(value / 65536)));
						if index >= length or sub(data, index + 1, index + 1) ~= "=" then
							insert(parts, strchar(floor(value % 65536 / 256)));
						end
						break
					end
					index = index + 1
				end
				arr[i] = concat(parts)
			end
		end
	end
]];

		local parser = Parser:new({
			LuaVersion = LuaVersion.Lua51;
		});

		local newAst = parser:parse(base64DecodeCode, Source.internal("ConstantArray.Base64Decoder", base64DecodeCode));
		local forStat = newAst.body.statements[1];

		visitast(newAst, nil, function(node, data)
			if(node.kind == AstKind.GlobalVariableExpression or node.kind == AstKind.AssignmentGlobalVariable) then
				if(node.name == "ARR") then
					return Source.inherit(node.kind == AstKind.AssignmentGlobalVariable and Ast.AssignmentVariable(self.arrSymbol) or Ast.VariableExpression(self.arrSymbol), node);
				end

				if(node.name == "LOOKUP_TABLE") then
					return Source.fill(self:createBase64Lookup(), self.generatedSpan);
				end
			end
		end)

		table.insert(ast.body.statements, 1, forStat);
	elseif self.Encoding == "base85" then
		local base85DecodeCode = [[
	do ]] .. table.concat(util.shuffle{
		"local lookup = LOOKUP_TABLE;",
		"local len = string.len;",
		"local sub = string.sub;",
		"local floor = math.floor;",
		"local strchar = string.char;",
		"local insert = table.insert;",
		"local concat = table.concat;",
		"local type = type;",
		"local arr = ARR;",
	}) .. [[
		for i = 1, #arr do
			local data = arr[i];
			if type(data) == "string" then
				local length = len(data)
				local parts = {}
				local index = 1
				while index <= length do
					local remain = length - index + 1
					local count = remain >= 5 and 5 or remain
					local value = 0
					local valid = count > 1

					for j = 0, 4 do
						local code
						if j < count then
							local ch = sub(data, index + j, index + j)
							code = lookup[ch]
							if not code then
								valid = false
								break
							end
						else
							code = 84
						end
						value = value * 85 + code
					end

					if valid then
						local b1 = floor(value / 16777216) % 256
						local b2 = floor(value / 65536) % 256
						local b3 = floor(value / 256) % 256
						local b4 = value % 256
						if count == 5 then
							insert(parts, strchar(b1, b2, b3, b4))
						elseif count == 4 then
							insert(parts, strchar(b1, b2, b3))
						elseif count == 3 then
							insert(parts, strchar(b1, b2))
						elseif count == 2 then
							insert(parts, strchar(b1))
						end
					end

					index = index + count
				end
				arr[i] = concat(parts)
			end
		end
	end
]];

		local parser = Parser:new({
			LuaVersion = LuaVersion.Lua51;
		});

		local newAst = parser:parse(base85DecodeCode, Source.internal("ConstantArray.Base85Decoder", base85DecodeCode));
		local forStat = newAst.body.statements[1];

		visitast(newAst, nil, function(node, data)
			if(node.kind == AstKind.GlobalVariableExpression or node.kind == AstKind.AssignmentGlobalVariable) then
				if(node.name == "ARR") then
					return Source.inherit(node.kind == AstKind.AssignmentGlobalVariable and Ast.AssignmentVariable(self.arrSymbol) or Ast.VariableExpression(self.arrSymbol), node);
				end

				if(node.name == "LOOKUP_TABLE") then
					return Source.fill(self:createBase85Lookup(), self.generatedSpan);
				end
			end
		end)

		table.insert(ast.body.statements, 1, forStat);
	elseif self.Encoding == "mixed" then
		local mixedDecodeCode = [[
	do ]] .. table.concat(util.shuffle{
		"local lookup64 = LOOKUP_TABLE_64;",
		"local lookup85 = LOOKUP_TABLE_85;",
		"local len = string.len;",
		"local sub = string.sub;",
		"local floor = math.floor;",
		"local strchar = string.char;",
		"local insert = table.insert;",
		"local concat = table.concat;",
		"local type = type;",
		"local arr = ARR;",
	}) .. [[
		for i = 1, #arr do
			local data = arr[i];
			if type(data) == "string" then
				local first = sub(data, 1, 1)
				if first == "]]..prefix_0..[[" then
					data = sub(data, 2)
					local length = len(data)
					local parts = {}
					local index = 1
					local value = 0
					local count = 0
					while index <= length do
						local char = sub(data, index, index)
						local code = lookup64[char]
						if code then
							value = value + code * (64 ^ (3 - count))
							count = count + 1
							if count == 4 then
								count = 0
								local c1 = floor(value / 65536)
								local c2 = floor(value % 65536 / 256)
								local c3 = value % 256
								insert(parts, strchar(c1, c2, c3))
								value = 0
							end
						elseif char == "=" then
							insert(parts, strchar(floor(value / 65536)));
							if index >= length or sub(data, index + 1, index + 1) ~= "=" then
								insert(parts, strchar(floor(value % 65536 / 256)));
							end
							break
						end
						index = index + 1
					end
					arr[i] = concat(parts)
				elseif first == "]]..prefix_1..[[" then
					data = sub(data, 2)
					local length = len(data)
					local parts = {}
					local idx = 1
					while idx <= length do
						local remain = length - idx + 1
						local count = remain >= 5 and 5 or remain
						local value = 0
						local valid = count > 1

						for j = 0, 4 do
							local code
							if j < count then
								local ch = sub(data, idx + j, idx + j)
								code = lookup85[ch]
								if not code then
									valid = false
									break
								end
							else
								code = 84
							end
							value = value * 85 + code
						end

						if valid then
							local b1 = floor(value / 16777216) % 256
							local b2 = floor(value / 65536) % 256
							local b3 = floor(value / 256) % 256
							local b4 = value % 256
							if count == 5 then
								insert(parts, strchar(b1, b2, b3, b4))
							elseif count == 4 then
								insert(parts, strchar(b1, b2, b3))
							elseif count == 3 then
								insert(parts, strchar(b1, b2))
							elseif count == 2 then
								insert(parts, strchar(b1))
							end
						end

						idx = idx + count
					end
					arr[i] = concat(parts)
				end
			end
		end
	end
]];

		local parser = Parser:new({
			LuaVersion = LuaVersion.Lua51;
		});

		local newAst = parser:parse(mixedDecodeCode, Source.internal("ConstantArray.MixedDecoder", mixedDecodeCode));
		local forStat = newAst.body.statements[1];

		visitast(newAst, nil, function(node, data)
			if(node.kind == AstKind.GlobalVariableExpression or node.kind == AstKind.AssignmentGlobalVariable) then
				if(node.name == "ARR") then
					return Source.inherit(node.kind == AstKind.AssignmentGlobalVariable and Ast.AssignmentVariable(self.arrSymbol) or Ast.VariableExpression(self.arrSymbol), node);
				end

				if(node.name == "LOOKUP_TABLE_64") then
					return Source.fill(self:createBase64Lookup(), self.generatedSpan);
				end

				if(node.name == "LOOKUP_TABLE_85") then
					return Source.fill(self:createBase85Lookup(), self.generatedSpan);
				end
			end
		end)

		table.insert(ast.body.statements, 1, forStat);
	end
end

function ConstantArray:createBase64Lookup()
	local entries = {};
	local i = 0;
	for char in string.gmatch(self.base64chars, ".") do
		table.insert(entries, Ast.KeyedTableEntry(Ast.StringExpression(char), Ast.NumberExpression(i)));
		i = i + 1;
	end
	util.shuffle(entries);
	return Source.fill(Ast.TableConstructorExpression(entries), self.generatedSpan);
end

function ConstantArray:createBase85Lookup()
	local entries = {};
	local i = 0;
	for char in string.gmatch(self.base85chars, ".") do
		table.insert(entries, Ast.KeyedTableEntry(Ast.StringExpression(char), Ast.NumberExpression(i)));
		i = i + 1;
	end
	util.shuffle(entries);
	return Source.fill(Ast.TableConstructorExpression(entries), self.generatedSpan);
end

function ConstantArray:encode(str)
	if self.Encoding == "base64" then
		return ((str:gsub('.', function(x)
			local r,b='',x:byte()
			for i=8,1,-1 do r=r..(b%2^i-b%2^(i-1)>0 and '1' or '0') end
			return r;
		end)..'0000'):gsub('%d%d%d?%d?%d?%d?', function(x)
			if (#x < 6) then return '' end
			local c=0
			for i=1,6 do c=c+(x:sub(i,i)=='1' and 2^(6-i) or 0) end
			return self.base64chars:sub(c+1,c+1)
		end)..({ '', '==', '=' })[#str%3+1]);
	elseif self.Encoding == "base85" then
		local result = {};
		local len = #str;
		local pos = 1;

		while pos <= len do
			local rem = len - pos + 1;
			local count = rem >= 4 and 4 or rem;
			local b1, b2, b3, b4 = string.byte(str, pos, pos + count - 1);
			b1, b2, b3, b4 = b1 or 0, b2 or 0, b3 or 0, b4 or 0;

			local value = ((b1 * 256 + b2) * 256 + b3) * 256 + b4;
			local chars = {};
			for i = 5, 1, -1 do
				local code = (value % 85) + 1;
				chars[i] = self.base85chars:sub(code, code);
				value = math.floor(value / 85);
			end

			result[#result + 1] = table.concat(chars, "", 1, count + 1);
			pos = pos + count;
		end

		return table.concat(result);
	elseif self.Encoding == "mixed" then
		if math.random() < 0.5 then
			local encoded = ((str:gsub('.', function(x)
				local r,b='',x:byte()
				for i=8,1,-1 do r=r..(b%2^i-b%2^(i-1)>0 and '1' or '0') end
				return r;
			end)..'0000'):gsub('%d%d%d?%d?%d?%d?', function(x)
				if (#x < 6) then return '' end
				local c=0
				for i=1,6 do c=c+(x:sub(i,i)=='1' and 2^(6-i) or 0) end
				return self.base64chars:sub(c+1,c+1)
			end)..({ '', '==', '=' })[#str%3+1]);
			return prefix_0 .. encoded;
		else
			local result = {};
			local len = #str;
			local pos = 1;

			while pos <= len do
				local rem = len - pos + 1;
				local count = rem >= 4 and 4 or rem;
				local b1, b2, b3, b4 = string.byte(str, pos, pos + count - 1);
				b1 = b1 or 0;
				b2 = b2 or 0;
				b3 = b3 or 0;
				b4 = b4 or 0;

				local value = ((b1 * 256 + b2) * 256 + b3) * 256 + b4;
				local chars = {};
				for i = 5, 1, -1 do
					local code = (value % 85) + 1;
					chars[i] = self.base85chars:sub(code, code);
					value = math.floor(value / 85);
				end

				result[#result + 1] = table.concat(chars, "", 1, count + 1);
				pos = pos + count;
			end

			return prefix_1 .. table.concat(result);
		end
	end
end

function ConstantArray:apply(ast, pipeline)
	initPrefixes();
	self.generatedSpan = Source.generated("ConstantArray");
	self.arrSymbol = Ast.LocalSymbol();

	self.base64chars = table.concat(util.shuffle{
		"A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
		"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
		"0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
		"+", "/",
	});

	self.base85chars = table.concat(util.shuffle{
		"!", "\\"", "#", "$", "%", "&", "'", "(", ")", "*", "+", ",", "-", ".", "/",
		"0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
		":", ";", "<", "=", ">", "?", "@",
		"A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O",
		"P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
		"[", "\\\\", "]", "^", "_", "\`",
		"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o",
		"p", "q", "r", "s", "t", "u",
	});

	self.constants = {};
	self.lookup = {};

	-- Extract Constants
	visitast(ast, nil, function(node, data)
		-- Apply only to some nodes
		if math.random() <= self.Threshold then
			node.__apply_constant_array = true;
			if node.kind == AstKind.StringExpression then
				self:addConstant(node.value);
			elseif not self.StringsOnly then
				if node.isConstant then
					if node.value ~= nil then
						self:addConstant(node.value);
					end
				end
			end
		end
	end);

	-- Shuffle Array
	if self.Shuffle then
		self.constants = util.shuffle(self.constants);
		self.lookup = {};
		for i, v in ipairs(self.constants) do
			self.lookup[v] = i;
		end
	end

	-- Set Wrapper Function Offset
	self.wrapperOffset = math.random(-self.MaxWrapperOffset, self.MaxWrapperOffset);
	self.wrapperSymbol = Ast.LocalSymbol();

	visitast(ast, function(node, data)
		-- Add Local Wrapper Functions
		if self.LocalWrapperCount > 0 and node.kind == AstKind.Block and node.isFunctionBlock and math.random() <= self.LocalWrapperThreshold then
			local symbol = Ast.LocalSymbol()
			data.functionData.local_wrappers = {
				symbol = symbol;
			};
			local nameLookup = {};
			for i = 1, self.LocalWrapperCount, 1 do
				local name;
				repeat
					name = callNameGenerator(pipeline.namegenerator, math.random(1, self.LocalWrapperArgCount * 16));
				until not nameLookup[name];
				nameLookup[name] = true;

				local offset = math.random(-self.MaxWrapperOffset, self.MaxWrapperOffset);
				local argPos = math.random(1, self.LocalWrapperArgCount);

				data.functionData.local_wrappers[i] = {
					arg = argPos,
					index = name,
					offset =  offset,
				};
				data.functionData.__used = false;
			end
		end
		if node.__apply_constant_array then
			data.functionData.__used = true;
		end
	end, function(node, data)
		-- Actually insert Statements to get the Constant Values
		if node.__apply_constant_array then
			if node.kind == AstKind.StringExpression then
				local replacement = self:getConstant(node.value, data);
				return Source.inherit(replacement, node);
			elseif not self.StringsOnly then
				if node.isConstant then
					if node.value ~= nil then
						local replacement = self:getConstant(node.value, data);
						return Source.inherit(replacement, node);
					end
				end
			end
			node.__apply_constant_array = nil;
		end

		-- Insert Local Wrapper Declarations
		if self.LocalWrapperCount > 0 and node.kind == AstKind.Block and node.isFunctionBlock and data.functionData.local_wrappers and data.functionData.__used then
			data.functionData.__used = nil;
			local elems = {};
			local wrappers = data.functionData.local_wrappers;
			for i = 1, self.LocalWrapperCount, 1 do
				local wrapper = wrappers[i];
				local argPos = wrapper.arg;
				local offset = wrapper.offset;
				local name = wrapper.index;

				local arg = nil;
				local args = {};

				for i = 1, self.LocalWrapperArgCount, 1 do
					args[i] = Ast.LocalSymbol();
					if i == argPos then
						arg = args[i];
					end
				end

				local addSubArg;

				-- Create add and Subtract code
				if offset < 0 then
					addSubArg = Ast.SubExpression(Ast.VariableExpression(arg), Ast.NumberExpression(-offset));
				else
					addSubArg = Ast.AddExpression(Ast.VariableExpression(arg), Ast.NumberExpression(offset));
				end

				local callArg = Ast.FunctionCallExpression(Ast.VariableExpression(self.wrapperSymbol), {
					addSubArg
				});

				elems[i] = Ast.KeyedTableEntry(
					Ast.StringExpression(name),
					Ast.FunctionLiteralExpression(args, Ast.Block({
						Ast.ReturnStatement({
							callArg
						});
					}))
				)
			end
			table.insert(node.statements, 1, Source.fill(Ast.LocalVariableDeclaration({
				wrappers.symbol
			}, {
				Ast.TableConstructorExpression(elems)
			}), self.generatedSpan));
		end
	end);

	self:addDecodeCode(ast);

	local steps = util.shuffle({
		-- Add Wrapper Function Code
		function()
			local arg = Ast.LocalSymbol();
			local addSubArg;

			-- Create add and Subtract code
			if self.wrapperOffset < 0 then
				addSubArg = Ast.SubExpression(Ast.VariableExpression(arg), Ast.NumberExpression(-self.wrapperOffset));
			else
				addSubArg = Ast.AddExpression(Ast.VariableExpression(arg), Ast.NumberExpression(self.wrapperOffset));
			end

			-- Create and Add the Function Declaration
			table.insert(ast.body.statements, 1, Source.fill(Ast.LocalFunctionDeclaration(self.wrapperSymbol, {
				arg
			}, Ast.Block({
				Ast.ReturnStatement({
					Ast.IndexExpression(
						Ast.VariableExpression(self.arrSymbol),
						addSubArg
					)
				});
			})), self.generatedSpan));

			-- Resulting Code:
			-- function xy(a)
			-- 		return ARR[a - 10]
			-- end
		end,
		-- Rotate Array and Add unrotate code
		function()
			if self.Rotate and #self.constants > 1 then
				local shift = math.random(1, #self.constants - 1);

				rotate(self.constants, -shift);
				self:addRotateCode(ast, shift);
			end
		end,
	});

	for i, f in ipairs(steps) do
		f();
	end

	-- Add the Array Declaration
	table.insert(ast.body.statements, 1, Source.fill(Ast.LocalVariableDeclaration({self.arrSymbol}, {self:createArray()}), self.generatedSpan));

	self.arrSymbol = nil;
	self.wrapperSymbol = nil;

	self.constants = nil;
	self.lookup = nil;
	self.generatedSpan = nil;
end

return ConstantArray;
`,"prometheus.steps.EncryptStrings":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- EncryptStrings.lua
--
-- This Script provides a Simple Obfuscation Step that encrypts strings

local Step = require("prometheus.step")
local Ast = require("prometheus.ast")
local Parser = require("prometheus.parser")
local Enums = require("prometheus.enums")
local visitast = require("prometheus.visitast");
local util = require("prometheus.util")
local Source = require("prometheus.source")
local hoistVmStrings = require("prometheus.vm.strings")
local AstKind = Ast.AstKind;

local EncryptStrings = Step:extend()
EncryptStrings.Description = "This Step will encrypt strings within your Program."
EncryptStrings.Name = "Encrypt Strings"

EncryptStrings.SettingsDescriptor = {
    HoistVmStrings = {type = "boolean", default = false},
}

function EncryptStrings:init(_) end


function EncryptStrings:CreateEncryptionService()
	local usedSeeds = {};

	local secret_key_6 = math.random(0, 63) -- 6-bit  arbitrary integer (0..63)
	local secret_key_7 = math.random(0, 127) -- 7-bit  arbitrary integer (0..127)
	local secret_key_44 = math.random(0, 17592186044415) -- 44-bit arbitrary integer (0..17592186044415)
	local secret_key_8 = math.random(0, 255); -- 8-bit  arbitrary integer (0..255)

	local floor = math.floor

	local function primitive_root_257(idx)
		local g, m, d = 1, 128, 2 * idx + 1
		repeat
			g, m, d = g * g * (d >= m and 3 or 1) % 257, m / 2, d % m
		until m < 1
		return g
	end

	local param_mul_8 = primitive_root_257(secret_key_7)
	local param_mul_45 = secret_key_6 * 4 + 1
	local param_add_45 = secret_key_44 * 2 + 1

	local state_45 = 0
	local state_8 = 2

	-- emit a key constant through tonumber() so the parser cannot fold it back
	-- into a bare literal; the string itself is later pooled/encrypted by
	-- ConstantArray + SplitStrings, so it stays out of plain text.
	local function hide(n)
		return 'tonumber("' .. tostring(n) .. '")'
	end

	local prev_values = {}
	local function set_seed(seed_53)
		state_45 = seed_53 % 35184372088832
		state_8 = seed_53 % 255 + 2
		prev_values = {}
	end

	local function gen_seed()
		local seed;
		repeat
			seed = math.random(0, 35184372088832);
		until not usedSeeds[seed];
		usedSeeds[seed] = true;
		return seed;
	end

	local function get_random_32()
		state_45 = (state_45 * param_mul_45 + param_add_45) % tonumber("35184372088832")
		repeat
			state_8 = state_8 * param_mul_8 % 257
		until state_8 ~= 1
		local r = state_8 % 32
		local n = floor(state_45 / 2 ^ (13 - (state_8 - r) / 32)) % 2 ^ 32 / 2 ^ r
		return floor(n % 1 * 2 ^ 32) + floor(n)
	end

	local function get_next_pseudo_random_byte()
		if #prev_values == 0 then
			local rnd = get_random_32() -- value 0..4294967295
			local low_16 = rnd % 65536
			local high_16 = (rnd - low_16) / 65536
			local b1 = low_16 % 256
			local b2 = (low_16 - b1) / 256
			local b3 = high_16 % 256
			local b4 = (high_16 - b3) / 256
			prev_values = { b1, b2, b3, b4 }
		end
		--print(unpack(prev_values))
		return table.remove(prev_values)
	end

	local function encrypt(str)
		local seed = gen_seed();
		set_seed(seed)
		local len = string.len(str)
		local out = {}
		local prevVal = secret_key_8;
		for i = 1, len do
			local byte = string.byte(str, i);
			out[i] = string.char((byte - (get_next_pseudo_random_byte() + prevVal)) % 256);
			prevVal = byte;
		end
		return table.concat(out), seed;
	end

    local function genCode()
        local code = [[
do
	]] .. table.concat(util.shuffle{
		"local floor = math.floor",
		"local random = math.random",
		"local remove = table.remove",
		"local char = string.char",
		"local state_45 = 0",
		"local state_8 = 2",
		"local charmap = {}",
		"local nums = {}"
	}, "\\n") .. [[
	for i = 1, 256 do
		nums[i] = i;
	end

	repeat
		local idx = random(1, #nums);
		local n = remove(nums, idx);
		charmap[n] = char(n - 1);
	until #nums == 0;

	local prev_values = {}
	local function get_next_pseudo_random_byte()
		if #prev_values == 0 then
			state_45 = (state_45 * ]] .. hide(param_mul_45) .. [[ + ]] .. hide(param_add_45) .. [[) % tonumber("35184372088832")
			repeat
				state_8 = state_8 * ]] .. hide(param_mul_8) .. [[ % tonumber("257")
			until state_8 ~= 1
			local r = state_8 % 32
			local shift = 13 - (state_8 - r) / 32
			local n = floor(state_45 / 2 ^ shift) % 4294967296 / 2 ^ r
			local rnd = floor(n % 1 * 4294967296) + floor(n)
			local low_16 = rnd % 65536
			local high_16 = (rnd - low_16) / 65536
			prev_values = { low_16 % 256, (low_16 - low_16 % 256) / 256, high_16 % 256, (high_16 - high_16 % 256) / 256 }
		end


		local prevValuesLen = #prev_values;
		local removed = prev_values[prevValuesLen];
		prev_values[prevValuesLen] = nil;
		return removed;
	end

	local realStrings = {};
	STRINGS = setmetatable({}, {
		__index = realStrings;
		__metatable = nil;
	});
  	function DECRYPT(str, seed)
		local realStringsLocal = realStrings;
		if(realStringsLocal[seed]) then return seed; else
			prev_values = {};
			local chars = charmap;
			state_45 = seed % tonumber("35184372088832")
			state_8 = seed % tonumber("255") + 2
			local len = #str;
			realStringsLocal[seed] = "";
			local prevVal = ]] .. hide(secret_key_8) .. [[;
			local s = "";
			for i=1, len, 1 do
				prevVal = (string.byte(str, i) + get_next_pseudo_random_byte() + prevVal) % 256
				s = s .. chars[prevVal + 1];
			end
			realStringsLocal[seed] = s;
		end
		return seed;
	end
end]]

		return code;
    end

    return {
        encrypt = encrypt,
        param_mul_45 = param_mul_45,
        param_mul_8 = param_mul_8,
        param_add_45 = param_add_45,
		secret_key_8 = secret_key_8,
        genCode = genCode,
    }
end

function EncryptStrings:apply(ast, _)
    if self.HoistVmStrings then hoistVmStrings(ast); end
    local Encryptor = self:CreateEncryptionService();

	local code = Encryptor.genCode();
	local newAst = Parser:new({ LuaVersion = Enums.LuaVersion.Lua51 }):parse(code, Source.internal("EncryptStrings.Decryptor", code));
	local doStat = newAst.body.statements[1];
	local generatedSpan = Source.generated("EncryptStrings");

	local decryptVar = Ast.LocalSymbol("_decrypt");
	local stringsVar = Ast.LocalSymbol("_strings");


	visitast(newAst, nil, function(node, data)
		if(node.kind == AstKind.FunctionDeclaration) then
			if(node.name == "DECRYPT") then
				node.symbol = decryptVar;
				node.name = nil;
			end
		end
		if(node.kind == AstKind.AssignmentVariable or node.kind == AstKind.VariableExpression or node.kind == AstKind.AssignmentGlobalVariable or node.kind == AstKind.GlobalVariableExpression) then
			if(node.name == "STRINGS") then
				if node.kind == AstKind.AssignmentVariable or node.kind == AstKind.AssignmentGlobalVariable then
					return Source.inherit(Ast.AssignmentVariable(stringsVar), node);
				end
				return Source.inherit(Ast.VariableExpression(stringsVar), node);
			end
		end
	end)

	visitast(ast, nil, function(node, data)
		if(node.kind == AstKind.StringExpression) then
			local encrypted, seed = Encryptor.encrypt(node.value);
			return Source.inherit(Ast.IndexExpression(Ast.VariableExpression(stringsVar), Ast.FunctionCallExpression(Ast.VariableExpression(decryptVar), {
				Ast.StringExpression(encrypted), Ast.NumberExpression(seed),
			})), node);
		end
	end)


	-- Insert to Main Ast
	table.insert(ast.body.statements, 1, doStat);
	table.insert(ast.body.statements, 1, Source.fill(Ast.LocalVariableDeclaration(util.shuffle{ decryptVar, stringsVar }, {}), generatedSpan));
	return ast
end

return EncryptStrings
`,"prometheus.steps.NumbersToExpressions":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- NumbersToExpressions.lua
--
-- This Script provides an Obfuscation Step, that converts Number Literals to expressions.
-- This step can now also convert numbers to different representations!
-- Supported representations: hex, binary, scientific, normal. Please note that binary is only supported in Lua 5.2 and above.

unpack = unpack or table.unpack

local Step = require("prometheus.step")
local Ast = require("prometheus.ast")
local visitast = require("prometheus.visitast")
local util = require("prometheus.util")
local logger = require("logger")
local Source = require("prometheus.source")
local AstKind = Ast.AstKind

local NumbersToExpressions = Step:extend()
NumbersToExpressions.Description = "This Step Converts number Literals to Expressions"
NumbersToExpressions.Name = "Numbers To Expressions"

NumbersToExpressions.SettingsDescriptor = {
	Threshold = {
		type = "number",
		default = 1,
		min = 0,
		max = 1,
	},

	InternalThreshold = {
		type = "number",
		default = 0.2,
		min = 0,
		max = 0.8,
	},

	NumberRepresentationMutation = {
		type = "boolean",
		default = false,
		aliases = { "NumberRepresentationMutaton" },
	},

	AllowedNumberRepresentations = {
		type = "table",
		default = {"hex", "scientific", "normal"},
		values = {"hex", "binary", "scientific", "normal"},
	},
}

local function generateModuloExpression(n)
	local rhs = n + math.random(1, 2^24)
	local multiplier = math.random(1, 2^8)
	local lhs = n + (multiplier * rhs)
	return lhs, rhs
end

local function contains(table, value)
	for _, v in ipairs(table) do
		if v == value then
			return true
		end
	end
	return false
end

function NumbersToExpressions:init(_)
	self.ExpressionGenerators = {
		function(val, depth) -- Addition
			local val2 = math.random(-2 ^ 20, 2 ^ 20)
			local diff = val - val2
			if tonumber(tostring(diff)) + tonumber(tostring(val2)) ~= val then
				return false
			end
			return Ast.AddExpression(
				self:CreateNumberExpression(val2, depth),
				self:CreateNumberExpression(diff, depth),
				false
			)
		end,

		function(val, depth) -- Subtraction
			local val2 = math.random(-2 ^ 20, 2 ^ 20)
			local diff = val + val2
			if tonumber(tostring(diff)) - tonumber(tostring(val2)) ~= val then
				return false
			end
			return Ast.SubExpression(
				self:CreateNumberExpression(diff, depth),
				self:CreateNumberExpression(val2, depth),
				false
			)
		end,

		function(val, depth) -- Modulo
			local lhs, rhs = generateModuloExpression(val)
			if tonumber(tostring(lhs)) % tonumber(tostring(rhs)) ~= val then
				return false
			end
			return Ast.ModExpression(
				self:CreateNumberExpression(lhs, depth),
				self:CreateNumberExpression(rhs, depth),
				false
			)
		end,
	}
end

function NumbersToExpressions:CreateNumberExpression(val, depth)
	-- Non-finite values have no safe integer or scientific representation.
	if val ~= val or val == math.huge or val == -math.huge then
		return Ast.NumberExpression(val)
	end

	if depth > 0 and math.random() >= self.InternalThreshold or depth > 15 then
		local format = self.AllowedNumberRepresentations[math.random(1, #self.AllowedNumberRepresentations)]
		if not self.NumberRepresentationMutation then
			return Ast.NumberExpression(val)
		end

		if format == "hex" then
			if val ~= math.floor(val) or val < 0 then
				return Ast.NumberExpression(val)
			end
			local ok, hexStr = pcall(string.format, "0x%X", val)
			-- Integer formatting can overflow or reject values outside its range.
			if not ok or tonumber(hexStr) ~= val then
				return Ast.NumberExpression(val)
			end
			local result = ""
			for i = 1, #hexStr do
				local c = hexStr:sub(i, i)
				if math.random() > 0.5 then
					result = result .. c:upper()
				else
					result = result .. c:lower()
				end
			end
			return Ast.NumberExpression(result)
		end

		if format == "binary" then
			if val ~= math.floor(val) or val < 0 then
				return Ast.NumberExpression(val)
			end
			local binary = ""
			local n = val
			if n == 0 then
				binary = "0"
			else
				while n > 0 do
					binary = (n % 2) .. binary
					n = math.floor(n / 2)
				end
			end
			return Ast.NumberExpression("0b" .. binary)
		end

		if format == "scientific" then
			if val == 0 then
				return Ast.NumberExpression(val)
			end

			local exp = math.floor(math.log10(math.abs(val)))
			local mantissa = val / (10 ^ exp)
			return Ast.NumberExpression(string.format("%.15ge%d", mantissa, exp))
		end

		if format == "normal" then
			return Ast.NumberExpression(val)
		end
	end

	local generators = util.shuffle({ unpack(self.ExpressionGenerators) })
	for _, generator in ipairs(generators) do
		local node = generator(val, depth + 1)
		if node then
			return node
		end
	end
	return Ast.NumberExpression(val)
end

function NumbersToExpressions:apply(ast)
	if contains(self.AllowedNumberRepresentations, "binary") then
		logger:warn("Warning: Binary representation is only supported in Lua 5.2 and above!")
	end

	visitast(ast, nil, function(node, _)
		if node.kind == AstKind.NumberExpression then
			if math.random() <= self.Threshold then
				return Source.inherit(self:CreateNumberExpression(node.value, 0), node)
			end
		end
	end)
end

return NumbersToExpressions
`,"prometheus.steps.ProxifyLocals":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- ProxifyLocals.lua
--
-- This Step wraps local values in proxy objects.

local Step = require("prometheus.step")
local Ast = require("prometheus.ast")
local visitast = require("prometheus.visitast")
local RandomLiterals = require("prometheus.randomLiterals")
local Source = require("prometheus.source")

local AstKind = Ast.AstKind
local ProxifyLocals = Step:extend()
ProxifyLocals.Description = "This Step wraps all locals into Proxy Objects"
ProxifyLocals.Name = "Proxify Locals"
ProxifyLocals.SettingsDescriptor = {
	LiteralType = {
		name = "LiteralType", description = "The type of the randomly generated literals",
		type = "enum", values = {"dictionary", "number", "string", "any"}, default = "string",
	},
}

local function shallowcopy(orig)
	local copy = {}
	for key, value in pairs(orig) do copy[key] = value end
	return copy
end

local function callNameGenerator(generatorFunction, ...)
	if type(generatorFunction) == "table" then generatorFunction = generatorFunction.generateName end
	return generatorFunction(...)
end

local MetatableExpressions = {
	{constructor = Ast.AddExpression, key = "__add"},
	{constructor = Ast.SubExpression, key = "__sub"},
	{constructor = Ast.IndexExpression, key = "__index"},
	{constructor = Ast.MulExpression, key = "__mul"},
	{constructor = Ast.DivExpression, key = "__div"},
	{constructor = Ast.PowExpression, key = "__pow"},
	{constructor = Ast.StrCatExpression, key = "__concat"},
}

function ProxifyLocals:init(_) end

local function generateLocalMetatableInfo(pipeline)
	local usedOps, info = {}, {}
	for _, name in ipairs({"setValue", "getValue", "index"}) do
		local op
		repeat op = MetatableExpressions[math.random(#MetatableExpressions)] until not usedOps[op]
		usedOps[op] = true
		info[name] = op
	end
	info.valueName = callNameGenerator(pipeline.namegenerator, math.random(1, 4096))
	return info
end

local function localSymbol(name)
	return Ast.LocalSymbol(name)
end

function ProxifyLocals:CreateAssignmentExpression(info, expr)
	local metatableVals = {}
	local setSelf, setArg = localSymbol(), localSymbol()
	local setFunction = Ast.FunctionLiteralExpression({setSelf, setArg}, Ast.Block({
		Ast.AssignmentStatement({
			Ast.AssignmentIndexing(Ast.VariableExpression(setSelf), Ast.StringExpression(info.valueName)),
		}, {Ast.VariableExpression(setArg)}),
	}))
	table.insert(metatableVals, Ast.KeyedTableEntry(Ast.StringExpression(info.setValue.key), setFunction))

	local getSelf, getArg = localSymbol(), localSymbol()
	local getValue
	if info.getValue.key == "__index" or info.setValue.key == "__index" then
		getValue = Ast.FunctionCallExpression(Ast.GlobalVariableExpression("rawget"), {
			Ast.VariableExpression(getSelf), Ast.StringExpression(info.valueName),
		})
	else
		getValue = Ast.IndexExpression(Ast.VariableExpression(getSelf), Ast.StringExpression(info.valueName))
	end
	local getFunction = Ast.FunctionLiteralExpression({getSelf, getArg}, Ast.Block({
		Ast.ReturnStatement({getValue}),
	}))
	table.insert(metatableVals, Ast.KeyedTableEntry(Ast.StringExpression(info.getValue.key), getFunction))

	local expression = Ast.FunctionCallExpression(Ast.VariableExpression(self.setMetatableSymbol), {
		Ast.TableConstructorExpression({Ast.KeyedTableEntry(Ast.StringExpression(info.valueName), expr)}),
		Ast.TableConstructorExpression(metatableVals),
	})
	-- The outer value is a replacement for the original initializer/RHS. The
	-- proxy implementation beneath it belongs to this generated helper source.
	expression.sourceSpan = expr and expr.sourceSpan
	return Source.fill(expression, self.generatedSpan)
end

function ProxifyLocals:apply(ast, pipeline)
	self.generatedSpan = Source.generated("ProxifyLocals")
	local localMetatableInfos = {}
	-- Rewrite exemptions belong to this invocation, including when the same
	-- step instance is applied repeatedly to an already transformed tree.
	local skipped, ignored = {}, {}
	local function isGlobal(node)
		return node.kind == AstKind.GlobalVariableExpression or node.kind == AstKind.AssignmentGlobalVariable
	end
	local function getLocalMetatableInfo(symbol)
		if not symbol or localMetatableInfos[symbol] == false then return nil end
		if localMetatableInfos[symbol] then return localMetatableInfos[symbol] end
		local info = generateLocalMetatableInfo(pipeline)
		localMetatableInfos[symbol] = info
		return info
	end
	local function disableMetatableInfo(symbol)
		if symbol then localMetatableInfos[symbol] = false end
	end

	self.setMetatableSymbol = localSymbol()
	self.emptyFunctionSymbol = localSymbol()
	-- Generated implementation bindings are never proxified themselves.
	localMetatableInfos[self.setMetatableSymbol] = false
	localMetatableInfos[self.emptyFunctionSymbol] = false
	self.emptyFunctionUsed = false
	local emptyFunctionDeclaration = Source.fill(Ast.LocalVariableDeclaration({self.emptyFunctionSymbol}, {
		Ast.FunctionLiteralExpression({}, Ast.Block({})),
	}), self.generatedSpan)
	skipped[emptyFunctionDeclaration] = true
	table.insert(ast.body.statements, 1, emptyFunctionDeclaration)

	visitast(ast, function(node)
		-- Declare first, then assign. The early declaration makes recursive
		-- references inside the function literal point at the same binding.
		if node.kind == AstKind.Block then
			local i = 1
			while i <= #node.statements do
				local statement = node.statements[i]
				if statement.kind == AstKind.LocalFunctionDeclaration then
					local info = getLocalMetatableInfo(statement.symbol)
					if info then
						local declaration = Ast.LocalVariableDeclaration({statement.symbol}, {})
						declaration.sourceSpan = statement.sourceSpan
						Source.fill(declaration, self.generatedSpan)
						skipped[declaration] = true
						local literal = Ast.FunctionLiteralExpression(statement.args, statement.body)
						literal.sourceSpan = statement.sourceSpan
						Source.fill(literal, self.generatedSpan)
						local target = Ast.AssignmentVariable(statement.symbol)
						ignored[target] = true
						local assignment = Ast.AssignmentStatement({target}, {
							self:CreateAssignmentExpression(info, literal),
						})
						assignment.sourceSpan = statement.sourceSpan
						Source.fill(assignment, self.generatedSpan)
						skipped[assignment] = true
						node.statements[i] = declaration
						table.insert(node.statements, i + 1, assignment)
						i = i + 1
					end
				end
				i = i + 1
			end
		end

		if node.kind == AstKind.ForStatement then disableMetatableInfo(node.symbol) end
		if node.kind == AstKind.ForInStatement then
			for _, symbol in ipairs(node.symbols) do disableMetatableInfo(symbol) end
		end
		if node.kind == AstKind.FunctionDeclaration or node.kind == AstKind.LocalFunctionDeclaration
			or node.kind == AstKind.FunctionLiteralExpression then
			for _, arg in ipairs(node.args) do
				if arg.kind == AstKind.VariableExpression then disableMetatableInfo(arg.symbol)
				elseif arg.kind == "LocalSymbol" then disableMetatableInfo(arg) end
			end
		end

		if node.kind == AstKind.AssignmentStatement and not skipped[node]
			and #node.lhs == 1 and node.lhs[1].kind == AstKind.AssignmentVariable then
			local variable = node.lhs[1]
			local info = not isGlobal(variable) and getLocalMetatableInfo(variable.symbol)
			if info then
				local args = shallowcopy(node.rhs)
				local reference = Ast.VariableExpression(variable.symbol)
				ignored[reference] = true
				args[1] = info.setValue.constructor(reference, args[1])
				self.emptyFunctionUsed = true
				local replacement = Ast.FunctionCallStatement(Ast.VariableExpression(self.emptyFunctionSymbol), args)
				replacement.sourceSpan = node.sourceSpan
				return Source.fill(replacement, self.generatedSpan)
			end
		end
	end, function(node)
		if node.kind == AstKind.LocalVariableDeclaration and not skipped[node] then
			for i, symbol in ipairs(node.symbols) do
				local info = getLocalMetatableInfo(symbol)
				if info then
					node.expressions[i] = self:CreateAssignmentExpression(info, node.expressions[i] or Ast.NilExpression())
				end
			end
		end
		if node.kind == AstKind.VariableExpression and not ignored[node] and not isGlobal(node) then
			local info = getLocalMetatableInfo(node.symbol)
			if info then
				local literal
				if self.LiteralType == "dictionary" then literal = RandomLiterals.Dictionary()
				elseif self.LiteralType == "number" then literal = RandomLiterals.Number()
				elseif self.LiteralType == "string" then literal = RandomLiterals.String(pipeline)
				else literal = RandomLiterals.Any(pipeline) end
				local replacement = info.getValue.constructor(node, literal)
				replacement.sourceSpan = node.sourceSpan
				return Source.fill(replacement, self.generatedSpan)
			end
		end
		if node.kind == AstKind.AssignmentVariable and not ignored[node] and not isGlobal(node) then
			local info = getLocalMetatableInfo(node.symbol)
			if info then
				ignored[node] = true
				local replacement = Ast.AssignmentIndexing(node, Ast.StringExpression(info.valueName))
				replacement.sourceSpan = node.sourceSpan
				return Source.fill(replacement, self.generatedSpan)
			end
		end
		if node.kind == AstKind.FunctionDeclaration and node.symbol then
			local info = getLocalMetatableInfo(node.symbol)
			if info then table.insert(node.indices, 1, info.valueName) end
		end
	end)

	table.insert(ast.body.statements, 1, Source.fill(Ast.LocalVariableDeclaration({self.setMetatableSymbol}, {
		Ast.GlobalVariableExpression("setmetatable"),
	}), self.generatedSpan))
	self.generatedSpan = nil
end

return ProxifyLocals
`,"prometheus.steps.SplitStrings":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- SplitStrings.lua
--
-- This Script provides a Simple Obfuscation Step for splitting Strings

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local visitAst = require("prometheus.visitast");
local Parser = require("prometheus.parser");
local util = require("prometheus.util");
local Source = require("prometheus.source");
local enums = require("prometheus.enums")

local LuaVersion = enums.LuaVersion;

local SplitStrings = Step:extend();
SplitStrings.Description = "This Step splits Strings to a specific or random length";
SplitStrings.Name = "Split Strings";

SplitStrings.SettingsDescriptor = {
	Threshold = {
		name = "Threshold",
		description = "The relative amount of nodes that will be affected",
		type = "number",
		default = 1,
		min = 0,
		max = 1,
	},
	MinLength = {
		name = "MinLength",
		description = "The minimal length for the chunks in that the Strings are splitted",
		type = "number",
		default = 5,
		min = 1,
		max = nil,
	},
	MaxLength = {
		name = "MaxLength",
		description = "The maximal length for the chunks in that the Strings are splitted",
		type = "number",
		default = 5,
		min = 1,
		max = nil,
	},
	ConcatenationType = {
		name = "ConcatenationType",
		description = "The Functions used for Concatenation. Note that when using custom, the String Array will also be Shuffled",
		type = "enum",
		values = {
			"strcat",
			"table",
			"custom",
		},
		default = "custom",
	},
	CustomFunctionType = {
		name = "CustomFunctionType",
		description = "The Type of Function code injection This Option only applies when custom Concatenation is selected.\\
Note that when choosing inline, the code size may increase significantly!",
		type = "enum",
		values = {
			"global",
			"local",
			"inline",
		},
		default = "global",
	},
	CustomLocalFunctionsCount = {
		name = "CustomLocalFunctionsCount",
		description = "The number of local functions per scope. This option only applies when CustomFunctionType = local",
		type = "number",
		default = 2,
		min = 1,
	}
}

function SplitStrings:init(settings) end

local function generateTableConcatNode(chunks, data)
	local chunkNodes = {};
	for i, chunk in ipairs(chunks) do
		table.insert(chunkNodes, Ast.TableEntry(Ast.StringExpression(chunk)));
	end
	local tb = Ast.TableConstructorExpression(chunkNodes);
	return Ast.FunctionCallExpression(Ast.VariableExpression(data.tableConcatSymbol), {tb});
end

local function generateStrCatNode(chunks)
	-- Put Together Expression for Concatenating String
	local generatedNode = nil;
	for i, chunk in ipairs(chunks) do
		if generatedNode then
			generatedNode = Ast.StrCatExpression(generatedNode, Ast.StringExpression(chunk));
		else
			generatedNode = Ast.StringExpression(chunk);
		end
	end
	return generatedNode
end

local customVariants = 2;
local custom1Code = [=[
function custom(table)
    local stringTable, str = table[#table], "";
    for i=1,#stringTable, 1 do
        str = str .. stringTable[table[i]];
	end
	return str
end
]=];

local custom2Code = [=[
function custom(tb)
	local str = "";
	for i=1, #tb / 2, 1 do
		str = str .. tb[#tb / 2 + tb[i]];
	end
	return str
end
]=];

local function generateCustomNodeArgs(chunks, data, variant)
	local shuffled = {};
	local shuffledIndices = {};
	for i = 1, #chunks, 1 do
		shuffledIndices[i] = i;
	end
	util.shuffle(shuffledIndices);

	for i, v in ipairs(shuffledIndices) do
		shuffled[v] = chunks[i];
	end

	-- Custom Function Type 1
	if variant == 1 then
		local args = {};
		local tbNodes = {};

		for i, v in ipairs(shuffledIndices) do
			table.insert(args, Ast.TableEntry(Ast.NumberExpression(v)));
		end

		for i, chunk in ipairs(shuffled) do
			table.insert(tbNodes, Ast.TableEntry(Ast.StringExpression(chunk)));
		end

		local tb = Ast.TableConstructorExpression(tbNodes);

		table.insert(args, Ast.TableEntry(tb));
		return {Ast.TableConstructorExpression(args)};

	-- Custom Function Type 2
	else

		local args = {};
		for i, v in ipairs(shuffledIndices) do
			table.insert(args, Ast.TableEntry(Ast.NumberExpression(v)));
		end
		for i, chunk in ipairs(shuffled) do
			table.insert(args, Ast.TableEntry(Ast.StringExpression(chunk)));
		end
		return {Ast.TableConstructorExpression(args)};
	end

end

local function generateCustomFunctionLiteral(variant)
	local parser = Parser:new({
		LuaVersion = LuaVersion.Lua51;
	});

	-- Custom Function Type 1
	if variant == 1 then
		local funcDeclNode = parser:parse(custom1Code, Source.internal("SplitStrings.CustomFunction1", custom1Code)).body.statements[1];
		local funcBody = funcDeclNode.body;
		local funcArgs = funcDeclNode.args;
		return Source.fill(Ast.FunctionLiteralExpression(funcArgs, funcBody), Source.generated("SplitStrings.CustomFunction"));

		-- Custom Function Type 2
	else
		local funcDeclNode = parser:parse(custom2Code, Source.internal("SplitStrings.CustomFunction2", custom2Code)).body.statements[1];
		local funcBody = funcDeclNode.body;
		local funcArgs = funcDeclNode.args;
		return Source.fill(Ast.FunctionLiteralExpression(funcArgs, funcBody), Source.generated("SplitStrings.CustomFunction"));
	end
end

local function generateGlobalCustomFunctionDeclaration(data)
	local parser = Parser:new({
		LuaVersion = LuaVersion.Lua51;
	});

	-- Custom Function Type 1
	if data.customFunctionVariant == 1 then
		local funcDeclNode = parser:parse(custom1Code, Source.internal("SplitStrings.GlobalFunction1", custom1Code)).body.statements[1];
		local funcBody = funcDeclNode.body;
		local funcArgs = funcDeclNode.args;
		return Source.fill(Ast.LocalVariableDeclaration({data.customFuncSymbol},
		{Ast.FunctionLiteralExpression(funcArgs, funcBody)}), Source.generated("SplitStrings.GlobalFunction"));
	-- Custom Function Type 2
	else
		local funcDeclNode = parser:parse(custom2Code, Source.internal("SplitStrings.GlobalFunction2", custom2Code)).body.statements[1];
		local funcBody = funcDeclNode.body;
		local funcArgs = funcDeclNode.args;
		return Source.fill(Ast.LocalVariableDeclaration({data.customFuncSymbol},
		{Ast.FunctionLiteralExpression(funcArgs, funcBody)}), Source.generated("SplitStrings.GlobalFunction"));
	end
end

function SplitStrings:variant()
	return math.random(1, customVariants);
end

function SplitStrings:apply(ast, pipeline)
	local data = { generatedSpan = Source.generated("SplitStrings") };


	if(self.ConcatenationType == "table") then
		data.tableConcatSymbol = Ast.LocalSymbol("_table_concat");
	elseif(self.ConcatenationType == "custom") then
		data.customFunctionType = self.CustomFunctionType;
		if data.customFunctionType == "global" then
			data.customFuncSymbol = Ast.LocalSymbol("_custom_concat");
			data.customFunctionVariant = self:variant();
		end
	end


	local customLocalFunctionsCount = self.CustomLocalFunctionsCount;
	local self2 = self;

	visitAst(ast, function(node, data)
		-- Previsit Function

		-- Create Local Function declarations
		if(self.ConcatenationType == "custom" and data.customFunctionType == "local" and node.kind == Ast.AstKind.Block and node.isFunctionBlock) then
			data.functionData.localFunctions = {};
			for i = 1, customLocalFunctionsCount, 1 do
				local symbol = Ast.LocalSymbol("_custom_concat");
				local variant = self:variant();
				table.insert(data.functionData.localFunctions, {
					symbol = symbol,
					variant = variant,
					used = false,
				});
			end
		end

	end, function(node, data)
		-- PostVisit Function

		-- Create actual function literals for local customFunctionType
		if(self.ConcatenationType == "custom" and data.customFunctionType == "local" and node.kind == Ast.AstKind.Block and node.isFunctionBlock) then
			for i, func in ipairs(data.functionData.localFunctions) do
				if func.used then
					local literal = generateCustomFunctionLiteral(func.variant);
					table.insert(node.statements, 1, Source.fill(Ast.LocalVariableDeclaration({func.symbol}, {literal}), data.generatedSpan));
				end
			end
		end


		-- Apply Only to String nodes
		if(node.kind == Ast.AstKind.StringExpression) then
			local original = node;
			local str = node.value;
			local chunks = {};
			local i = 1;

			-- Split String into Parts of length between MinLength and MaxLength
			while i <= string.len(str) do
				local len = math.random(self.MinLength, self.MaxLength);
				table.insert(chunks, string.sub(str, i, i + len - 1));
				i = i + len;
			end

			if(#chunks > 1) then
				if math.random() < self.Threshold then
					if self.ConcatenationType == "strcat" then
						node = generateStrCatNode(chunks);
					elseif self.ConcatenationType == "table" then
						node = generateTableConcatNode(chunks, data);
					elseif self.ConcatenationType == "custom" then
						if self.CustomFunctionType == "global" then
							local args = generateCustomNodeArgs(chunks, data, data.customFunctionVariant);
							node = Ast.FunctionCallExpression(Ast.VariableExpression(data.customFuncSymbol), args);
						elseif self.CustomFunctionType == "local" then
							local lfuncs = data.functionData.localFunctions;
							local idx = math.random(1, #lfuncs);
							local func = lfuncs[idx];
							local args = generateCustomNodeArgs(chunks, data, func.variant);
							func.used = true;
							node = Ast.FunctionCallExpression(Ast.VariableExpression(func.symbol), args);
						elseif self.CustomFunctionType == "inline" then
							local variant = self:variant();
							local args = generateCustomNodeArgs(chunks, data, variant);
							local literal = generateCustomFunctionLiteral(variant);
							node = Ast.FunctionCallExpression(literal, args);
						end
					end
				end
			end

			return Source.inherit(node, original), true;
		end
	end, data)


	if(self.ConcatenationType == "table") then
		table.insert(ast.body.statements, 1, Source.fill(Ast.LocalVariableDeclaration({data.tableConcatSymbol},
		{Ast.IndexExpression(Ast.GlobalVariableExpression("table"), Ast.StringExpression("concat"))}), data.generatedSpan));
	elseif(self.ConcatenationType == "custom" and self.CustomFunctionType == "global") then
		table.insert(ast.body.statements, 1, generateGlobalCustomFunctionDeclaration(data));
	end
end

return SplitStrings;
`,"prometheus.steps.Vmify":`-- Compile Lua AST into register instructions and a generated Lua interpreter.
local Step = require('prometheus.step')
local Compiler = require('prometheus.vm.compiler')
local Emit = require('prometheus.vm.emit')

local Vmify = Step:extend()
Vmify.Name = 'Vmify'
Vmify.Description = 'Compiles functions into register instructions executed by a generated Lua VM.'
Vmify.SettingsDescriptor = {}

function Vmify:init() end

function Vmify:apply(ast)
    return Emit.ast(Compiler:compile(ast))
end

return Vmify
`,"prometheus.steps.Watermark":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- Watermark.lua
--
-- This Script provides a Step that will add a watermark to the script

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local Source = require("prometheus.source");

local Watermark = Step:extend();
Watermark.Description = "This Step will add a watermark to the script";
Watermark.Name = "Watermark";

Watermark.SettingsDescriptor = {
  Content = {
    name = "Content",
    description = "The Content of the Watermark",
    type = "string",
    default = "This Script is Part of the Prometheus Obfuscator by levno-710",
  },
  CustomVariable = {
    name = "Custom Variable",
    description = "The Variable that will be used for the Watermark",
    type = "string",
    default = "_WATERMARK",
  }
}

function Watermark:init(settings)
	
end

function Watermark:apply(ast)
  local body = ast.body;
  if string.len(self.Content) > 0 then
    local generatedSpan = Source.generated("Watermark");
    local watermark = Ast.AssignmentGlobalVariable(self.CustomVariable);
    local arg = Ast.LocalSymbol("_watermark_arg");
    local statement = Source.fill(Ast.PassSelfFunctionCallStatement(Ast.StringExpression(self.Content), "gsub", {
      Ast.StringExpression(".+"),
      Ast.FunctionLiteralExpression({
        Ast.VariableExpression(arg)
      }, Ast.Block({
        Ast.AssignmentStatement({
          watermark
        }, {
          Ast.VariableExpression(arg)
        })
      }))
    }), generatedSpan);

    table.insert(ast.body.statements, 1, statement)
  end
end

return Watermark;
`,"prometheus.steps.WatermarkCheck":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- WatermarkCheck.lua
--
-- This Script provides a Step that will add a watermark to the script

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local Watermark = require("prometheus.steps.Watermark");
local Source = require("prometheus.source");

local WatermarkCheck = Step:extend();
WatermarkCheck.Description = "This Step will add a watermark to the script";
WatermarkCheck.Name = "WatermarkCheck";

WatermarkCheck.SettingsDescriptor = {
  Content = {
    name = "Content",
    description = "The Content of the WatermarkCheck",
    type = "string",
    default = "This Script is Part of the Prometheus Obfuscator by levno-710",
  },
}

local function callNameGenerator(generatorFunction, ...)
	if(type(generatorFunction) == "table") then
		generatorFunction = generatorFunction.generateName;
	end
	return generatorFunction(...);
end

function WatermarkCheck:init(_) end

function WatermarkCheck:apply(ast, pipeline)
  local generatedSpan = Source.generated("WatermarkCheck");
  self.CustomVariable = "_" .. callNameGenerator(pipeline.namegenerator, math.random(10000000000, 100000000000));
  pipeline:addStep(Watermark:new(self));

  local body = ast.body;
  local watermarkExpression = Ast.StringExpression(self.Content);
  local watermark = Ast.GlobalVariableExpression(self.CustomVariable);
  local notEqualsExpression = Ast.NotEqualsExpression(watermark, watermarkExpression);
  local ifBody = Ast.Block({Ast.ReturnStatement({})});

  table.insert(body.statements, 1, Source.fill(Ast.IfStatement(notEqualsExpression, ifBody, {}, nil), generatedSpan));
end

return WatermarkCheck;
`,"prometheus.steps.WrapInFunction":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- WrapInFunction.lua
--
-- This Script provides a Simple Obfuscation Step that wraps the entire Script into a function

local Step = require("prometheus.step");
local Ast = require("prometheus.ast");
local Source = require("prometheus.source");

local WrapInFunction = Step:extend();
WrapInFunction.Description = "This Step Wraps the Entire Script into a Function";
WrapInFunction.Name = "Wrap in Function";

WrapInFunction.SettingsDescriptor = {
	Iterations = {
		name = "Iterations",
		description = "The Number Of Iterations",
		type = "number",
		default = 1,
		min = 1,
		max = nil,
	}
}

function WrapInFunction:init(_) end

function WrapInFunction:apply(ast)
	for i = 1, self.Iterations, 1 do
		local body = ast.body;

		ast.body = Source.fill(Ast.Block({
			Ast.ReturnStatement({
				Ast.FunctionCallExpression(Ast.FunctionLiteralExpression({Ast.VarargExpression()}, body), {Ast.VarargExpression()})
			});
		}), Source.generated("WrapInFunction"));
	end
end

return WrapInFunction;
`,"prometheus.steps":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- steps.lua
--
-- This Script provides a collection of obfuscation steps.

local Cff = require("prometheus.steps.Cff");

return {
	WrapInFunction = require("prometheus.steps.WrapInFunction"),
	SplitStrings = require("prometheus.steps.SplitStrings"),
	Cff = Cff,
	ControlFlowFlattening = Cff,
	Vmify = require("prometheus.steps.Vmify"),
	ConstantArray = require("prometheus.steps.ConstantArray"),
	ProxifyLocals = require("prometheus.steps.ProxifyLocals"),
	AntiTamper = require("prometheus.steps.AntiTamper"),
	EncryptStrings = require("prometheus.steps.EncryptStrings"),
	NumbersToExpressions = require("prometheus.steps.NumbersToExpressions"),
	AddVararg = require("prometheus.steps.AddVararg"),
	WatermarkCheck = require("prometheus.steps.WatermarkCheck"),
}
`,"prometheus.tokenizer":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- tokenizer.lua
-- Overview:
-- This Script provides a class for lexical Analysis of lua code.
-- This Tokenizer is Capable of tokenizing LuaU and Lua5.1
local Enums = require("prometheus.enums");
local util = require("prometheus.util");
local logger = require("logger");
local config = require("config");

local LuaVersion = Enums.LuaVersion;
local lookupify = util.lookupify;
local unlookupify = util.unlookupify;
local escape = util.escape;
local chararray = util.chararray;
local keys = util.keys;
local Tokenizer = {};

Tokenizer.EOF_CHAR = "<EOF>";
Tokenizer.WHITESPACE_CHARS = lookupify{
	" ", "\\t", "\\n", "\\r",
}

Tokenizer.ANNOTATION_CHARS = lookupify(chararray("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"))
Tokenizer.ANNOTATION_START_CHARS = lookupify(chararray("!@"))

Tokenizer.Conventions = Enums.Conventions;

Tokenizer.TokenKind = {
	Eof = "Eof",
	Keyword = "Keyword",
	Symbol = "Symbol",
	Ident = "Identifier",
	Number = "Number",
	String = "String",
}

Tokenizer.EOF_TOKEN = {
	kind = Tokenizer.TokenKind.Eof,
	value = "<EOF>",
	startPos = -1,
	endPos = -1,
	source = "<EOF>",
}

local function token(self, startPos, kind, value)
	local line, linePos = self:getPosition(startPos);
	local endLine, endLinePos = self:getPosition(self.index);
	local annotations = self.annotations
	self.annotations = {};
	return {
		kind = kind,
		value = value,
		startPos = startPos,
		endPos = self.index,
		source = self.source:sub(startPos + 1, self.index),
		line = line,
		linePos = linePos,
		endLine = endLine,
		endLinePos = endLinePos,
		annotations = annotations,
	}
end

local function generateError(self, message)
	local line, linePos = self:getPosition(self.index);
	return "Lexing Error at Position " .. tostring(line) .. ":" .. tostring(linePos) .. ", " .. message;
end

local function generateWarning(token, message)
	return "Warning at Position " .. tostring(token.line) .. ":" .. tostring(token.linePos) .. ", " .. message;
end

function Tokenizer:getPosition(i)
	if not self.positionLines[i] then i = self.length end
	return self.positionLines[i] or 1, self.positionColumns[i] or 1
end

--// Prepare byte-coordinate positions for every offset from 0 through length.
function Tokenizer:prepareGetPosition()
	-- Dense numeric arrays avoid allocating a separate table for every byte.
	local positionLines, positionColumns = {[0] = 1}, {[0] = 1}
	local line, column = 1, 1
	local previousNewline

	for offset = 1, self.length do
		local character = self.source:sub(offset, offset)
		if character == "\\r" or character == "\\n" then
			local paired = util.isNewlinePair(previousNewline, character)
			if not paired then line = line + 1 end
			column = 1
			-- Consume CRLF/LFCR as a pair; its second byte cannot also
			-- start a pair with the following newline.
			previousNewline = not paired and character or nil
		else
			column = column + 1
			previousNewline = nil
		end
		positionLines[offset], positionColumns[offset] = line, column
	end

	self.positionLines, self.positionColumns = positionLines, positionColumns
end

-- Constructor for Tokenizer
function Tokenizer:new(settings)
	local luaVersion = (settings and (settings.luaVersion or settings.LuaVersion)) or LuaVersion.LuaU;
	local conventions = Tokenizer.Conventions[luaVersion];

	if(conventions == nil) then
		logger:error("The Lua Version \\"" .. luaVersion .. "\\" is not recognized by the Tokenizer! Please use one of the following: \\"" .. table.concat(keys(Tokenizer.Conventions), "\\",\\"") .. "\\"");
	end

	local tokenizer = {
		index = 0, -- Index where the current char is read
		length = 0,
		source = "", -- Source to Tokenize
		luaVersion = luaVersion, -- LuaVersion to be used while Tokenizing
		allowInternalIdentifiers = settings and settings.AllowInternalIdentifiers == true,
		conventions = conventions;

		NumberChars = conventions.NumberChars,
		NumberCharsLookup = lookupify(conventions.NumberChars),
		Keywords = conventions.Keywords,
		KeywordsLookup = lookupify(conventions.Keywords),
		BinaryNumberChars = conventions.BinaryNumberChars,
		BinaryNumberCharsLookup = lookupify(conventions.BinaryNumberChars);
		BinaryNums = conventions.BinaryNums,
		HexadecimalNums = conventions.HexadecimalNums,
		HexNumberChars = conventions.HexNumberChars,
		HexNumberCharsLookup = lookupify(conventions.HexNumberChars),
		DecimalExponent = conventions.DecimalExponent,
		DecimalSeperators = conventions.DecimalSeperators,
		IdentChars = conventions.IdentChars,
		IdentCharsLookup = lookupify(conventions.IdentChars),

		EscapeSequences = conventions.EscapeSequences,
		NumericalEscapes = conventions.NumericalEscapes,
		EscapeZIgnoreNextWhitespace = conventions.EscapeZIgnoreNextWhitespace,
		HexEscapes = conventions.HexEscapes,
		UnicodeEscapes = conventions.UnicodeEscapes,

		SymbolChars = conventions.SymbolChars,
		SymbolCharsLookup = lookupify(conventions.SymbolChars),
		MaxSymbolLength = conventions.MaxSymbolLength,
		Symbols = conventions.Symbols,
		SymbolsLookup = lookupify(conventions.Symbols),

		StringStartLookup = lookupify({"\\"", "\\'"}),
		annotations = {},
		positionLines = {[0] = 1},
		positionColumns = {[0] = 1},
	};

	setmetatable(tokenizer, self);
	self.__index = self;

	return tokenizer;
end

-- Reset State of Tokenizer to Tokenize another File
function Tokenizer:reset()
	self.index = 0;
	self.length = 0;
	self.source = "";
	self.annotations = {};
	self.positionLines = {[0] = 1};
	self.positionColumns = {[0] = 1};
end

-- Append String to this Tokenizer
function Tokenizer:append(code)
	self.source = self.source .. code
	self.length = self.length + code:len();
	self:prepareGetPosition();
end

-- Function to peek the n'th char in the source of the tokenizer
local function peek(self, n)
	n = n or 0;
	local i = self.index + n + 1;
	if i > self.length then
		return Tokenizer.EOF_CHAR
	end
	return self.source:sub(i, i);
end

-- Function to get the next char in the source
local function get(self)
	local i = self.index + 1;
	if i > self.length then
		logger:error(generateError(self, "Unexpected end of Input"));
	end
	self.index = self.index + 1;
	return self.source:sub(i, i);
end

-- The same as get except it throws an Error if the char is not contained in charOrLookup
local function expect(self, charOrLookup)
	if(type(charOrLookup) == "string") then
		charOrLookup = {[charOrLookup] = true};
	end

	local char = peek(self);
	if charOrLookup[char] ~= true then
		local etb = unlookupify(charOrLookup);
		for i, v in ipairs(etb) do
			etb[i] = escape(v);
		end
		local errorMessage = "Unexpected char \\"" .. escape(char) .. "\\"! Expected one of \\"" .. table.concat(etb, "\\",\\"") .. "\\"";
		logger:error(generateError(self, errorMessage));
	end

	self.index = self.index + 1;
	return char;
end

-- Returns wether the n'th char is in the lookup
local function is(self, charOrLookup, n)
	local char = peek(self, n);
	if(type(charOrLookup) == "string") then
		return char == charOrLookup;
	end
	return charOrLookup[char];
end

function Tokenizer:parseAnnotation()
	if is(self, Tokenizer.ANNOTATION_START_CHARS) then
		self.index = self.index + 1;
		local source, length = {}, 0;
		while(is(self, Tokenizer.ANNOTATION_CHARS)) do
			source[length + 1] = get(self)
			length = #source
		end
		if length > 0 then
			self.annotations[string.lower(table.concat(source))] = true;
		end
		return nil;
	end
	return get(self);
end

-- skip one or 0 Comments and return wether one was found
function Tokenizer:skipComment()
	if(is(self, "-", 0) and is(self, "-", 1)) then
		self.index = self.index + 2;
		if(is(self, "[")) then
			self.index = self.index + 1;
			local eqCount = 0;
			while(is(self, "=")) do
				self.index = self.index + 1;
				eqCount = eqCount + 1;
			end
			if(is(self, "[")) then
				-- Multiline Comment
				-- Get all Chars to Closing bracket but also consider that the count of equal signs must be the same
				while true do
					if(self:parseAnnotation() == ']') then
						local eqCount2 = 0;
						while(is(self, "=")) do
							self.index = self.index + 1;
							eqCount2 = eqCount2 + 1;
						end
						if(is(self, "]")) then
							if(eqCount2 == eqCount) then
								self.index = self.index + 1;
								return true
							end
						end
					end
				end
			end
		end
		-- Single Line Comment
		-- Get all Chars to next Newline
		while(self.index < self.length and self:parseAnnotation() ~= "\\n") do end
		return true;
	end
	return false;
end

-- skip All Whitespace and Comments to next Token
function Tokenizer:skipWhitespaceAndComments()
	while self:skipComment() do end
	while is(self, Tokenizer.WHITESPACE_CHARS) do
		self.index = self.index + 1;
		while self:skipComment() do end
	end
end

local function int(self, chars, seperators)
	local buffer = {};
	while true do
		if (is(self, chars)) then
			buffer[#buffer + 1] = get(self)
		elseif (is(self, seperators)) then
			self.index = self.index + 1;
		else
			break
		end
	end
	return table.concat(buffer);
end

-- Lex the next token as a Number
function Tokenizer:number()
	local startPos = self.index;
	local source = expect(self, setmetatable({["."] = true}, {__index = self.NumberCharsLookup}));

	if source == "0" then
		if self.BinaryNums and is(self, lookupify(self.BinaryNums)) then
			self.index = self.index + 1;
			source = int(self, self.BinaryNumberCharsLookup, lookupify(self.DecimalSeperators or {}));
			local value = tonumber(source, 2);
			return token(self, startPos, Tokenizer.TokenKind.Number, value);
		end

		if self.HexadecimalNums and is(self, lookupify(self.HexadecimalNums)) then
			self.index = self.index + 1;
			source = int(self, self.HexNumberCharsLookup, lookupify(self.DecimalSeperators or {}));
			local value = tonumber(source, 16);
			return token(self, startPos, Tokenizer.TokenKind.Number, value);
		end
	end

	if source == "." then
		source = source .. int(self, self.NumberCharsLookup, lookupify(self.DecimalSeperators or {}));
	else
		source = source .. int(self, self.NumberCharsLookup, lookupify(self.DecimalSeperators or {}));
		if(is(self, ".")) then
			source = source .. get(self) .. int(self, self.NumberCharsLookup, lookupify(self.DecimalSeperators or {}));
		end
	end

	if(self.DecimalExponent and is(self, lookupify(self.DecimalExponent))) then
		source = source .. get(self);
		if(is(self, lookupify({"+","-"}))) then
			source = source .. get(self);
		end
		local v = int(self, self.NumberCharsLookup, lookupify(self.DecimalSeperators or {}));
		if(v:len() < 1) then
			logger:error(generateError(self, "Expected a Valid Exponent!"));
		end
		source = source .. v;
	end

	local value = tonumber(source);
	return token(self, startPos, Tokenizer.TokenKind.Number, value);
end

-- Lex the Next Token as Identifier or Keyword
function Tokenizer:ident()
	local startPos = self.index;
	local source = expect(self, self.IdentCharsLookup)
	local sourceAddContent = {source}
	while(is(self, self.IdentCharsLookup)) do
		-- source = source .. get(self);
		table.insert(sourceAddContent, get(self))
	end
	source = table.concat(sourceAddContent)
	if(self.KeywordsLookup[source]) then
		return token(self, startPos, Tokenizer.TokenKind.Keyword, source);
	end

	local tk = token(self, startPos, Tokenizer.TokenKind.Ident, source);

	if(not self.allowInternalIdentifiers
		and string.sub(source, 1, string.len(config.IdentPrefix)) == config.IdentPrefix) then
		logger:warn(generateWarning(tk, string.format("identifiers should not start with \\"%s\\" as this may break the program", config.IdentPrefix)));
	end

	return tk;
end

function Tokenizer:singleLineString()
	local startPos = self.index;
	local startChar = expect(self, self.StringStartLookup);
	local buffer = {};

	while (not is(self, startChar)) do
		local char = get(self);

		-- Single Line String may not contain Linebreaks except when they are escaped by \\
		if(char == '\\n') then
			self.index = self.index - 1;
			logger:error(generateError(self, "Unterminated String"));
		end


		if(char == "\\\\") then
			char = get(self);

			local escape = self.EscapeSequences[char];
			if(type(escape) == "string") then
				char = escape;

			elseif(self.NumericalEscapes and self.NumberCharsLookup[char]) then
				local numstr = char;

				if(is(self, self.NumberCharsLookup)) then
					char = get(self);
					numstr = numstr .. char;
				end

				if(is(self, self.NumberCharsLookup)) then
					char = get(self);
					numstr = numstr .. char;
				end

				char = string.char(tonumber(numstr));

			elseif(self.UnicodeEscapes and char == "u") then
				expect(self, "{");
				local num = "";
				while (is(self, self.HexNumberCharsLookup)) do
					num = num .. get(self);
				end
				expect(self, "}");
				char = util.utf8char(tonumber(num, 16));
			elseif(self.HexEscapes and char == "x") then
				local hex = expect(self, self.HexNumberCharsLookup) .. expect(self, self.HexNumberCharsLookup);
				char = string.char(tonumber(hex, 16));
			elseif(self.EscapeZIgnoreNextWhitespace and char == "z") then
				char = "";
				while(is(self, Tokenizer.WHITESPACE_CHARS)) do
					self.index = self.index + 1;
				end
			end
		end

		--// since table.insert is slower in lua51
		buffer[#buffer + 1] = char
	end

	expect(self, startChar);

	return token(self, startPos, Tokenizer.TokenKind.String, table.concat(buffer))
end

function Tokenizer:multiLineString()
	local startPos = self.index;
	if(is(self, "[")) then
		self.index = self.index + 1;
		local eqCount = 0;
		while(is(self, "=")) do
			self.index = self.index + 1;
			eqCount = eqCount + 1;
		end
		if(is(self, "[")) then
			-- Multiline String
			-- Parse String to Closing bracket but also consider that the count of equal signs must be the same

			-- Lua normalizes CR, LF, CRLF, and LFCR line breaks to LF in long strings.
			local function normalizedNewline(char)
				local nextChar = peek(self)
				if (char == "\\r" and nextChar == "\\n") or (char == "\\n" and nextChar == "\\r") then
					self.index = self.index + 1
				end
				return "\\n"
			end

			-- Skip one leading newline sequence, if present.
			self.index = self.index + 1;
			if(is(self, "\\n") or is(self, "\\r")) then
				normalizedNewline(get(self))
			end

			local value = "";
			while true do
				local char = get(self);
				if char == "\\n" or char == "\\r" then
					char = normalizedNewline(char)
				end
				if(char == ']') then
					local eqCount2 = 0;
					while(is(self, "=")) do
						char = char .. get(self);
						eqCount2 = eqCount2 + 1;
					end
					if(is(self, "]")) then
						if(eqCount2 == eqCount) then
							self.index = self.index + 1;
							return token(self, startPos, Tokenizer.TokenKind.String, value), true
						end
					end
				end
				value = value .. char;
			end
		end
	end
	self.index = startPos;
	return nil, false -- There was not an actual multiline string at the given Position
end

function Tokenizer:symbol()
	local startPos = self.index;
	local maxLength = math.min(self.MaxSymbolLength, self.length - self.index)
	for len = maxLength, 1, -1 do
		local str = self.source:sub(self.index + 1, self.index + len);
		if self.SymbolsLookup[str] then
			self.index = self.index + len;
			return token(self, startPos, Tokenizer.TokenKind.Symbol, str);
		end
	end
	logger:error(generateError(self, "Unknown Symbol"));
end


-- get the Next token
function Tokenizer:next()
	-- Skip All Whitespace before the token
	self:skipWhitespaceAndComments();

	local startPos = self.index;
	if startPos >= self.length then
		return token(self, startPos, Tokenizer.TokenKind.Eof);
	end

	-- Numbers
	if(is(self, self.NumberCharsLookup)) then
		return self:number();
	end

	-- Identifiers and Keywords
	if(is(self, self.IdentCharsLookup)) then
		return self:ident();
	end

	-- Singleline String Literals
	if(is(self, self.StringStartLookup)) then
		return self:singleLineString();
	end

	-- Multiline String Literals
	if(is(self, "[", 0)) then
		-- The isString variable is due to the fact that "[" could also be a symbol for indexing
		local value, isString = self:multiLineString();
		if isString then
			return value;
		end
	end

	-- Number starting with dot
	if(is(self, ".") and is(self, self.NumberCharsLookup, 1)) then
		return self:number();
	end

	-- Symbols
	if(is(self, self.SymbolCharsLookup)) then
		return self:symbol();
	end


	logger:error(generateError(self, "Unexpected char \\"" .. escape(peek(self)) .. "\\"!"));
end

function Tokenizer:scanAll()
	local tb = {};
	repeat
		local token = self:next();
		table.insert(tb, token);
	until token.kind == Tokenizer.TokenKind.Eof
	return tb
end

return Tokenizer
`,"prometheus.traceback":`-- Utilities for translating generated Lua traceback locations through a source map.

local Traceback = {}
local util = require('prometheus.util')

local function normalize_path(path)
	return (path or ""):gsub("\\\\", "/"):gsub("/+", "/")
end

local function basename(path)
	path = normalize_path(path)
	return path:match("([^/]+)$") or path
end

local function trim(value)
	return value:match("^%s*(.-)%s*$")
end

local function map_file_matches(filename, mapFile)
	filename = trim(filename):gsub("^@", "")
	mapFile = trim(mapFile or "")
	if filename == "" or mapFile == "" then
		return false
	end

	local normalizedFilename = normalize_path(filename)
	local normalizedMapFile = normalize_path(mapFile)
	if normalizedFilename == normalizedMapFile or basename(normalizedFilename) == basename(normalizedMapFile) then
		return true
	end
	-- Lua shortens long chunk filenames to "..." followed by their tail.
	-- Require a substantial retained suffix to avoid guessing from short names.
	if normalizedFilename:sub(1, 3) == "..." then
		local suffix = normalizedFilename:sub(4)
		return #suffix >= 32 and normalizedMapFile:sub(-#suffix) == suffix
	end
	return false
end

local function source_match(candidate, mapFile)
	candidate = trim(candidate)
	local normalizedCandidate = normalize_path(candidate:gsub("^@", ""))
	local normalizedMapFile = normalize_path(trim(mapFile or ""))
	if normalizedCandidate == normalizedMapFile then
		return ""
	end

	-- Lua runtimes prefix the main chunk error with their executable name,
	-- such as "lua: " or "lua5.1: ". Only strip a runtime prefix when its
	-- remainder matches the generated filename, so colons in paths are safe.
	local prefix, rest = candidate:match("^([%a][%w_.-]*:%s+)(.*)$")
	if prefix and map_file_matches(rest, mapFile) then
		return prefix
	end
	if map_file_matches(candidate, mapFile) then
		return ""
	end
	return nil
end

local function find_lua_location(line, mapFile)
	local searchAt = 1
	local selected
	while true do
		local first, afterNumber, number = line:find(":(%d+):", searchAt)
		if not first then
			break
		end

		local candidate = line:sub(1, first - 1)
		local wrapper = source_match(candidate, mapFile)
		if wrapper then
			selected = {
				start = first,
				line = tonumber(number),
				wrapper = wrapper,
				indent = line:match("^(%s*)") or "",
			}
		end
		searchAt = afterNumber + 1
	end
	return selected
end

local function find_luau_location(line, mapFile)
	local indent, body = line:match("^(%s*)(.*)$")
	local prefix, filename, separator, number, suffix = body:match("^(Script%s+['\\"])(.-)(['\\"],%s*Line%s+)(%d+)(.*)$")
	if prefix and source_match(filename, mapFile) then
		return {
			indent = indent,
			luauPrefix = prefix,
			luauSeparator = separator,
			line = tonumber(number),
			luauSuffix = suffix,
		}
	end
	return nil
end

local function split_lines(value)
	local lines = {}
	local start = 1
	while true do
		local newline = value:find("\\n", start, true)
		if not newline then
			if start <= #value then
				lines[#lines + 1] = value:sub(start):gsub("\\r$", "")
			end
			break
		end
		lines[#lines + 1] = value:sub(start, newline - 1):gsub("\\r$", "")
		start = newline + 1
		if start > #value then
			break
		end
	end
	return lines, value:sub(-1) == "\\n"
end

local function map_directory(mapPath)
	local normalized = normalize_path(mapPath or "")
	return normalized:match("^(.*)/[^/]*$") or "."
end

local function is_absolute(path)
	path = normalize_path(path)
	return path:sub(1, 1) == "/" or path:match("^%a:/") ~= nil
end

local function resolve_source_path(source, sourceRoot, mapPath)
	local normalizedSource = normalize_path(source)
	if is_absolute(normalizedSource) then
		return normalizedSource
	end

	local root = normalize_path(sourceRoot or "")
	if root ~= "" and not is_absolute(root) then
		root = map_directory(mapPath) .. "/" .. root
	elseif root == "" then
		root = map_directory(mapPath)
	end
	return normalize_path(root .. "/" .. normalizedSource)
end

local function read_source(source, sourceRoot, mapPath)
	local path = resolve_source_path(source, sourceRoot, mapPath)
	local file = io.open(path, "rb")
	if not file then
		return nil, path
	end
	local content = file:read("*a")
	file:close()
	return content, path
end

local function excerpt_lines(content)
	local lines = {}
	local start = 1
	while true do
		local newline = content:find('[\\r\\n]', start)
		if not newline then
			lines[#lines + 1] = content:sub(start)
			break
		end
		lines[#lines + 1] = content:sub(start, newline - 1)
		local paired = util.isNewlinePair(content:sub(newline, newline), content:sub(newline + 1, newline + 1))
		start = newline + (paired and 2 or 1)
	end
	return lines
end

local function source_map_api(explicitApi)
	if explicitApi and type(explicitApi.lookup) == "function" then
		return explicitApi
	end

	-- Keeping the explicit API parameter optional makes this module convenient
	-- to use directly while the CLI passes the public Prometheus.SourceMap API.
	local ok, api = pcall(require, "prometheus.sourcemap")
	if ok and type(api) == "table" and type(api.lookup) == "function" then
		return api
	end
	return nil
end

local function rewrite_lines(lines, map, mapApi)
	local rewritten = {}
	local locations = {}
	for _, line in ipairs(lines) do
		local luau = find_luau_location(line, map.file)
		if luau then
			local location = mapApi.lookup(map, luau.line)
			if location then
				local indent = luau.indent
				line = indent .. luau.luauPrefix .. location.source .. luau.luauSeparator
					.. tostring(location.line) .. luau.luauSuffix
					locations[#locations + 1] = location
			end
		else
			local location = find_lua_location(line, map.file)
			if location then
				local mapped = mapApi.lookup(map, location.line)
				if mapped then
					local before = line:sub(1, location.start - 1)
					local prefix = before:match("^(%s*)") or ""
					line = prefix .. location.wrapper .. mapped.source .. ":" .. tostring(mapped.line)
						.. line:sub(location.start + #tostring(location.line) + 1)
					locations[#locations + 1] = mapped
				end
			end
		end
		rewritten[#rewritten + 1] = line
	end
	return rewritten, locations
end

local function append_excerpts(lines, locations, map, mapPath)
	if #locations == 0 then
		return lines
	end

	local excerptBlocks = {}
	local seen = {}
	for _, location in ipairs(locations) do
		local key = tostring(location.source) .. ":" .. tostring(location.line)
		if not seen[key] then
			seen[key] = true
			local content = location.content
			local sourcePath
			if content == nil then
				content, sourcePath = read_source(location.source, map.sourceRoot, mapPath)
			end

			local block = { string.format("  %s:%d", location.source, location.line) }
			if content == nil then
				block[#block + 1] = "    (source excerpt unavailable: could not read " .. tostring(sourcePath) .. ")"
			else
				local sourceLines = excerpt_lines(content)
				local first = math.max(1, location.line - 2)
				local last = math.min(#sourceLines, location.line + 2)
				for lineNumber = first, last do
					local marker = lineNumber == location.line and ">" or " "
					block[#block + 1] = string.format("    %s %d | %s", marker, lineNumber, sourceLines[lineNumber])
				end
				if #sourceLines == 0 then
					block[#block + 1] = "    (source excerpt unavailable: source is empty)"
				end
			end
			excerptBlocks[#excerptBlocks + 1] = table.concat(block, "\\n")
		end
	end

	lines[#lines + 1] = ""
	lines[#lines + 1] = "Source excerpts:"
	for _, block in ipairs(excerptBlocks) do
		lines[#lines + 1] = block
	end
	return lines
end

function Traceback.format(traceback, map, mapPath, explicitMapApi)
	assert(type(traceback) == "string", "traceback must be a string")
	assert(type(map) == "table", "source map must be a table")
	local mapApi = source_map_api(explicitMapApi)
	assert(mapApi, "source map lookup API is unavailable")
	local lines, hadTrailingNewline = split_lines(traceback)
	local rewritten, locations = rewrite_lines(lines, map, mapApi)
	append_excerpts(rewritten, locations, map, mapPath)
	local result = table.concat(rewritten, "\\n")
	if hadTrailingNewline then
		result = result .. "\\n"
	end
	return result
end

return Traceback
`,"prometheus.unparser":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- unparser.lua
-- Overview:
-- This Script provides a class for lua code generation from an ast
-- This UnParser is Capable of generating LuaU and Lua5.1
--
-- Note that a LuaU ast can only be unparsed as LuaU if it contains any continue statements
--
-- Settings Object:
-- luaVersion : The LuaVersion of the Script

local config = require("config");
local Ast = require("prometheus.ast");
local analyzeBindings = require("prometheus.bindinganalysis");
local renameVariables = require("prometheus.names");
local Enums = require("prometheus.enums");
local util = require("prometheus.util");
local logger = require("logger");
local Source = require("prometheus.source");
local SourceMapWriter = require("prometheus.sourcemapwriter");

local lookupify = util.lookupify;
local LuaVersion = Enums.LuaVersion;
local AstKind = Ast.AstKind;

local Unparser = {}

Unparser.SPACE = config.SPACE;
Unparser.TAB = config.TAB;

local function escapeString(str)
	str = util.escape(str)
	return str;
end

function Unparser:new(settings)
	local luaVersion = settings.LuaVersion or LuaVersion.LuaU;
	local conventions = Enums.Conventions[luaVersion];
	local unparser = {
		luaVersion = luaVersion;
		conventions = conventions;
		identCharsLookup = lookupify(conventions.IdentChars);
		numberCharsLookup = lookupify(conventions.NumberChars);
		prettyPrint = settings and settings.PrettyPrint or false;
		sourceMap = settings and settings.SourceMap or false;
		includeSources = not settings or settings.SourceMapIncludeSources ~= false;
		notIdentPattern = "[^" .. table.concat(conventions.IdentChars, "") .. "]";
		numberPattern = "^[" .. table.concat(conventions.NumberChars, "") .. "]";
		highlight = settings and settings.Highlight or false;
		keywordsLookup = lookupify(conventions.Keywords);
	}

	setmetatable(unparser, self);
	self.__index = self;

	return unparser;
end

function Unparser:isValidIdentifier(source)
	if(string.find(source, self.notIdentPattern)) then
		return false;
	end
	if(string.find(source, self.numberPattern)) then
		return false;
	end
	if self.keywordsLookup[source] then
		return false;
	end
	return #source > 0;
end

function Unparser:setPrettyPrint(prettyPrint)
	self.prettyPrint = prettyPrint;
end

function Unparser:getPrettyPrint()
	return self.prettyPrint;
end

function Unparser:tabs(i, ws_needed)
	return self.prettyPrint and string.rep(self.TAB, i) or ws_needed and self.SPACE or "";
end

function Unparser:newline(ws_needed)
	return self.prettyPrint and "\\n" or ws_needed and self.SPACE or "";
end

function Unparser:whitespaceIfNeeded(following, ws)
	if(self.prettyPrint or self.identCharsLookup[self:edge(following, false)]) then
		return ws or self.SPACE;
	end
	return "";
end

function Unparser:whitespaceIfNeeded2(leading, ws)
	if(self.prettyPrint or self.identCharsLookup[self:edge(leading, true)]) then
		return ws or self.SPACE;
	end
	return "";
end

function Unparser:optionalWhitespace(ws)
	return self.prettyPrint and (ws or self.SPACE) or "";
end

function Unparser:whitespace(ws)
	return self.SPACE or ws;
end

-- Lexical checks must see rendered characters, not private provenance tags.
function Unparser:edge(text, last)
	if self._sourceSpans then
		local pattern = last and '%z[^%z]*%z$' or '^%z[^%z]*%z'
		while text:find(pattern) do text = text:gsub(pattern, '') end
	end
	return last and text:sub(-1) or text:sub(1, 1)
end

function Unparser:tagText(text, node)
	if not self._sourceSpans then return text end
	local span = node.sourceSpan
	assert(span, 'Missing source span on ' .. tostring(node.kind))
	local id = #self._sourceSpans + 1
	self._sourceSpans[id] = span
	return '\\0' .. id .. '\\0' .. text .. '\\0/\\0'
end

function Unparser:unparse(ast)
	if(ast.kind ~= AstKind.TopNode) then
		logger:error("Unparser:unparse expects a TopNode as first argument")
	end
	analyzeBindings(ast);
	-- Preserve symbol identity even for generated trees whose preferred names
	-- collide. Keep existing names whenever lexical lookup would be unambiguous.
	local attempts = {};
	renameVariables(ast, {
		Keywords = self.conventions.Keywords,
		generateName = function(_, scope, originalName)
			-- Symbol names are preferences. Make them valid identifier spellings
			-- before resolving collisions and reserved words in the allocator.
			local base = originalName:gsub(self.notIdentPattern, "_");
			if #base == 0 or base:find(self.numberPattern) then base = "_" .. base; end
			attempts[scope] = attempts[scope] or {};
			local count = attempts[scope][base] or 0;
			attempts[scope][base] = count + 1;
			return count == 0 and base or base .. "_" .. count;
		end,
	});

	if self.sourceMap then
		Source.fill(ast, Source.generated('unparser'))
		self._sourceSpans = {};
		local ok, code, map = pcall(function()
			local tagged = self:unparseBlock(ast.body)
			return SourceMapWriter.render(tagged, self._sourceSpans, self.luaVersion, self.includeSources)
		end)
		self._sourceSpans = nil
		if not ok then error(code, 0) end
		return code, map
	end
	return self:unparseBlock(ast.body);
end

-- Helper to join parts table (optimized string building)
local function joinParts(parts)
	return table.concat(parts)
end

function Unparser:unparseBlock(block, tabbing)
	if(#block.statements < 1) then
		return self:whitespace();
	end

	local parts = {}

	for i, statement in ipairs(block.statements) do
		if(statement.kind ~= AstKind.NopStatement) then
			local statementCode = self:unparseStatement(statement, tabbing);
			if(not self.prettyPrint and #parts > 0 and self:edge(statementCode, false) == "(") then
				-- This is so that the following works:
				-- print("Test");(function() print("Test2") end)();
				statementCode = self:tagText(";", statement) .. statementCode;
			end
			local ws = self:whitespaceIfNeeded2(#parts > 0 and parts[#parts] or "", self:whitespaceIfNeeded(statementCode, self:newline(true)));
			if i ~= 1 then
				parts[#parts + 1] = ws;
			end
			if(self.prettyPrint) then
				statementCode = statementCode .. self:tagText(";", statement)
			end
			parts[#parts + 1] = statementCode;
		end
	end

	return joinParts(parts);
end

function Unparser:unparseStatement(statement, tabbing)
	tabbing = tabbing and tabbing + 1 or 0;
	local parts = {};
	local function push(...) -- Helper to add multiple strings efficiently
		for i = 1, select('#', ...) do
			parts[#parts + 1] = select(i, ...)
		end
	end

	if(statement.kind == AstKind.ContinueStatement) then
		push("continue");

	-- Break Statement
	elseif(statement.kind == AstKind.BreakStatement) then
		push("break");

	-- Do Statement
	elseif(statement.kind == AstKind.DoStatement) then
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push("do", self:whitespaceIfNeeded(bodyCode, self:newline(true)),
			bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- While Statement
	elseif(statement.kind == AstKind.WhileStatement) then
		local expressionCode = self:unparseExpression(statement.condition, tabbing);
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push("while", self:whitespaceIfNeeded(expressionCode), expressionCode, self:whitespaceIfNeeded2(expressionCode),
			"do", self:whitespaceIfNeeded(bodyCode, self:newline(true)),
			bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- Repeat Until Statement
	elseif(statement.kind == AstKind.RepeatStatement) then
		local expressionCode = self:unparseExpression(statement.condition, tabbing);
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push("repeat", self:whitespaceIfNeeded(bodyCode, self:newline(true)),
			bodyCode,
			self:whitespaceIfNeeded2(bodyCode, self:newline() .. self:tabs(tabbing, true)), "until",
			self:whitespaceIfNeeded(expressionCode), expressionCode);

	-- For Statement
	elseif(statement.kind == AstKind.ForStatement) then
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push("for", self:whitespace(), statement.symbol and statement.symbol.name or statement.name, self:optionalWhitespace(), "=");
		push(self:optionalWhitespace(), self:unparseExpression(statement.initialValue, tabbing), ",");
		push(self:optionalWhitespace(), self:unparseExpression(statement.finalValue, tabbing), ",");
		local incrementByCode = statement.incrementBy and self:unparseExpression(statement.incrementBy, tabbing) or "1";
		push(self:optionalWhitespace(), incrementByCode, self:whitespaceIfNeeded2(incrementByCode), "do",
			self:whitespaceIfNeeded(bodyCode, self:newline(true)),
			bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- For In Statement
	elseif(statement.kind == AstKind.ForInStatement) then
		push("for", self:whitespace());
		for i, symbol in ipairs(statement.symbols) do
			if(i ~= 1) then
				push(",", self:optionalWhitespace());
			end
			push(symbol.name);
		end
		push(self:whitespace(), "in");
		local exprcode = self:unparseExpression(statement.expressions[1], tabbing);
		push(self:whitespaceIfNeeded(exprcode), exprcode);
		for i = 2, #statement.expressions, 1 do
			exprcode = self:unparseExpression(statement.expressions[i], tabbing);
			push(",", self:optionalWhitespace(), exprcode);
		end
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push(self:whitespaceIfNeeded2(#parts > 0 and parts[#parts] or ""), "do", self:whitespaceIfNeeded(bodyCode, self:newline(true)),
			bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- If Statement
	elseif(statement.kind == AstKind.IfStatement) then
		local exprcode = self:unparseExpression(statement.condition, tabbing);
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push("if", self:whitespaceIfNeeded(exprcode), exprcode, self:whitespaceIfNeeded2(exprcode), "then",
			self:whitespaceIfNeeded(bodyCode, self:newline(true)), bodyCode);

		for i, eif in ipairs(statement.elseifs) do
			exprcode = self:unparseExpression(eif.condition, tabbing);
			bodyCode = self:unparseBlock(eif.body, tabbing);
			local lastPart = #parts > 0 and parts[#parts] or "";
			push(self:newline(false), self:whitespaceIfNeeded2(lastPart, self:tabs(tabbing, true)),
				"elseif", self:whitespaceIfNeeded(exprcode), exprcode, self:whitespaceIfNeeded2(exprcode),
				"then", self:whitespaceIfNeeded(bodyCode, self:newline(true)), bodyCode);
		end

		if(statement.elsebody) then
			bodyCode = self:unparseBlock(statement.elsebody, tabbing);
			local lastPart = #parts > 0 and parts[#parts] or "";
			push(self:newline(false), self:whitespaceIfNeeded2(lastPart, self:tabs(tabbing, true)),
				"else", self:whitespaceIfNeeded(bodyCode, self:newline(true)), bodyCode);
		end

		push(self:newline(false), self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- Function Declaration
	elseif(statement.kind == AstKind.FunctionDeclaration) then
		local funcname = statement.symbol and statement.symbol.name or statement.name;
		for _, index in ipairs(statement.indices) do
			funcname = funcname .. "." .. index;
		end
		push("function", self:whitespace(), funcname, "(");
		for i, arg in ipairs(statement.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			if(arg.kind == AstKind.VarargExpression) then
				push("...");
			else
				push(self:tagText(arg.symbol.name, arg));
			end
		end
		push(")");
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push(self:newline(false), bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- Local Function Declaration
	elseif(statement.kind == AstKind.LocalFunctionDeclaration) then
		local funcname = statement.symbol and statement.symbol.name or statement.name;
		push("local", self:whitespace(), "function", self:whitespace(), funcname, "(");
		for i, arg in ipairs(statement.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			if(arg.kind == AstKind.VarargExpression) then
				push("...");
			else
				push(self:tagText(arg.symbol.name, arg));
			end
		end
		push(")");
		local bodyCode = self:unparseBlock(statement.body, tabbing);
		push(self:newline(false), bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");

	-- Local Variable Declaration
	elseif(statement.kind == AstKind.LocalVariableDeclaration) then
		push("local", self:whitespace());
		for i, symbol in ipairs(statement.symbols) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(symbol.name);
		end
		if(#statement.expressions > 0) then
			push(self:optionalWhitespace(), "=", self:optionalWhitespace());
			for i, expr in ipairs(statement.expressions) do
				if i > 1 then
					push(",", self:optionalWhitespace());
				end
				push(self:unparseExpression(expr, tabbing + 1));
			end
		end

	-- Function Call Statement
	elseif(statement.kind == AstKind.FunctionCallStatement) then
		if not (statement.base.kind == AstKind.IndexExpression or statement.base.kind == AstKind.VariableExpression or statement.base.kind == AstKind.GlobalVariableExpression) then
			push("(", self:unparseExpression(statement.base, tabbing), ")");
		else
			push(self:unparseExpression(statement.base, tabbing));
		end
		push("(");
		for i, arg in ipairs(statement.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(arg, tabbing));
		end
		push(")");

	-- Pass Self Function Call Statement
	elseif(statement.kind == AstKind.PassSelfFunctionCallStatement) then
		if not (statement.base.kind == AstKind.IndexExpression or statement.base.kind == AstKind.VariableExpression or statement.base.kind == AstKind.GlobalVariableExpression) then
			push("(", self:unparseExpression(statement.base, tabbing), ")");
		else
			push(self:unparseExpression(statement.base, tabbing));
		end
		push(":", statement.passSelfFunctionName, "(");
		for i, arg in ipairs(statement.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(arg, tabbing));
		end
		push(")");

	elseif(statement.kind == AstKind.AssignmentStatement) then
		for i, primary_expr in ipairs(statement.lhs) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(primary_expr, tabbing));
		end
		push(self:optionalWhitespace(), "=", self:optionalWhitespace());
		for i, expr in ipairs(statement.rhs) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(expr, tabbing + 1));
		end

	-- Return Statement
	elseif(statement.kind == AstKind.ReturnStatement) then
		push("return");
		if(#statement.args > 0) then
			local exprcode = self:unparseExpression(statement.args[1], tabbing);
			push(self:whitespaceIfNeeded(exprcode), exprcode);
			for i = 2, #statement.args, 1 do
				exprcode = self:unparseExpression(statement.args[i], tabbing);
				push(",", self:optionalWhitespace(), exprcode);
			end
		end

	elseif self.luaVersion == LuaVersion.LuaU then
		local compoundOperators = {
			[AstKind.CompoundAddStatement] = "+=",
			[AstKind.CompoundSubStatement] = "-=",
			[AstKind.CompoundMulStatement] = "*=",
			[AstKind.CompoundDivStatement] = "/=",
			[AstKind.CompoundModStatement] = "%=",
			[AstKind.CompoundPowStatement] = "^=",
			[AstKind.CompoundConcatStatement] = "..=",
		}

		local operator = compoundOperators[statement.kind]
		if operator then
			push(self:unparseExpression(statement.lhs, tabbing), self:optionalWhitespace(), operator,
				self:optionalWhitespace(), self:unparseExpression(statement.rhs, tabbing));
		else
			logger:error(string.format("\\"%s\\" is not a valid unparseable statement in %s!", statement.kind, self.luaVersion))
		end
	end

	return self:tabs(tabbing, false) .. joinParts(parts);
end

function Unparser:unparseExpression(expression, tabbing)
	if expression.isParenthesizedExpression then
		local unwrapped = {}
		for k, v in pairs(expression) do
			unwrapped[k] = v
		end
		unwrapped.isParenthesizedExpression = nil
		return "(" .. self:unparseExpression(unwrapped, tabbing) .. ")"
	end

	local parts = {};
	local function push(...)
		for i = 1, select('#', ...) do
			parts[#parts + 1] = select(i, ...)
		end
	end

	if(expression.kind == AstKind.BooleanExpression) then
		return expression.value and "true" or "false";
	end

	if(expression.kind == AstKind.NumberExpression) then
		local value = expression.value;
		local str = tostring(value);
		-- Some steps supply numeric source strings rather than numeric values.
		if(type(value) == "number") then
			if(value ~= value) then
				return "(0/0)";
			end
			if(value == math.huge) then
				return "2e1024";
			end
			if(value == -math.huge) then
				return "-2e1024";
			end
			-- Keep compact output when it round-trips; doubles can need 17 digits.
			if(tonumber(str) ~= value) then
				str = string.format("%.17g", value);
			end
		end
		if(str:sub(1, 2) == "0.") then
			str = str:sub(2);
		end
		return str;
	end

	if(expression.kind == AstKind.GlobalVariableExpression or expression.kind == AstKind.AssignmentGlobalVariable) then
		return expression.name;
	end

	if(expression.kind == AstKind.VariableExpression or expression.kind == AstKind.AssignmentVariable) then
		return expression.symbol.name;
	end

	if(expression.kind == AstKind.StringExpression) then
		return "\\"" .. escapeString(expression.value) .. "\\"";
	end

	if(expression.kind == AstKind.NilExpression) then
		return "nil";
	end

	if(expression.kind == AstKind.VarargExpression) then
		return "...";
	end

	local k = AstKind.OrExpression;
	if(expression.kind == k) then
		local lhs = self:unparseExpression(expression.lhs, tabbing);
		local rhs = self:unparseExpression(expression.rhs, tabbing);
		return lhs .. self:whitespaceIfNeeded2(lhs) .. "or" .. self:whitespaceIfNeeded(rhs) .. rhs;
	end

	k = AstKind.AndExpression;
	if(expression.kind == k) then
		local lhs = self:unparseExpression(expression.lhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.lhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			lhs = "(" .. lhs .. ")";
		end

		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		return lhs .. self:whitespaceIfNeeded2(lhs) .. "and" .. self:whitespaceIfNeeded(rhs) .. rhs;
	end

	local comparisonOps = {
		[AstKind.LessThanExpression] = "<",
		[AstKind.GreaterThanExpression] = ">",
		[AstKind.LessThanOrEqualsExpression] = "<=",
		[AstKind.GreaterThanOrEqualsExpression] = ">=",
		[AstKind.NotEqualsExpression] = "~=",
		[AstKind.EqualsExpression] = "==",
	}

	local op = comparisonOps[expression.kind]
	if op then
		k = expression.kind
		local lhs = self:unparseExpression(expression.lhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.lhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			lhs = "(" .. lhs .. ")";
		end

		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		return lhs .. self:optionalWhitespace() .. op .. self:optionalWhitespace() .. rhs;
	end

	k = AstKind.StrCatExpression
	if expression.kind == k then
		local lhs = self:unparseExpression(expression.lhs, tabbing)
		if Ast.astKindExpressionToNumber(expression.lhs.kind) >= Ast.astKindExpressionToNumber(k) then
			lhs = "(" .. lhs .. ")"
		end

		local rhs = self:unparseExpression(expression.rhs, tabbing)
		if Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k) then
			rhs = "(" .. rhs .. ")"
		end

		if self.numberCharsLookup[self:edge(lhs, true)] then
			lhs = lhs .. " "
		end

		return lhs .. self:optionalWhitespace() .. (self:edge(rhs, false) == "." and ".. " or "..") .. self:optionalWhitespace() .. rhs
	end

	local arithmeticOps = {
		[AstKind.AddExpression] = "+",
		[AstKind.SubExpression] = "-",
		[AstKind.MulExpression] = "*",
		[AstKind.DivExpression] = "/",
		[AstKind.ModExpression] = "%",
		[AstKind.PowExpression] = "^",
	}

	op = arithmeticOps[expression.kind]
	if op then
		k = expression.kind
		local lhs = self:unparseExpression(expression.lhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.lhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			lhs = "(" .. lhs .. ")";
		end

		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		if op == "-" and self:edge(rhs, false) == "-" then
			rhs = "(" .. rhs .. ")";
		end

		return lhs .. self:optionalWhitespace() .. op .. self:optionalWhitespace() .. rhs;
	end

	-- Unary Expressions
	k = AstKind.NotExpression;
	if(expression.kind == k) then
		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		return "not" .. self:whitespaceIfNeeded(rhs) .. rhs;
	end

	k = AstKind.NegateExpression;
	if(expression.kind == k) then
		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		if self:edge(rhs, false) == "-" then
			rhs = "(" .. rhs .. ")";
		end

		return "-" .. rhs;
	end

	k = AstKind.LenExpression;
	if(expression.kind == k) then
		local rhs = self:unparseExpression(expression.rhs, tabbing);
		if(Ast.astKindExpressionToNumber(expression.rhs.kind) >= Ast.astKindExpressionToNumber(k)) then
			rhs = "(" .. rhs .. ")";
		end

		return "#" .. rhs;
	end

	k = AstKind.IndexExpression;
	if(expression.kind == k or expression.kind == AstKind.AssignmentIndexing) then
		local base = self:unparseExpression(expression.base, tabbing);
		if(expression.base.kind == AstKind.VarargExpression or Ast.astKindExpressionToNumber(expression.base.kind) > Ast.astKindExpressionToNumber(k) or expression.base.kind == AstKind.StringExpression or expression.base.kind == AstKind.NumberExpression or expression.base.kind == AstKind.NilExpression) then
			base = "(" .. base .. ")";
		end

		-- Identifier Indexing e.g: x.y instead of x["y"];
		if(expression.index.kind == AstKind.StringExpression and self:isValidIdentifier(expression.index.value)) then
			return base .. "." .. self:tagText(expression.index.value, expression.index);
		end

		-- Index never needs parens
		local index = self:unparseExpression(expression.index, tabbing);
		return base .. "[" .. index .. "]";
	end

	k = AstKind.FunctionCallExpression;
	if(expression.kind == k) then
		if not (expression.base.kind == AstKind.IndexExpression or expression.base.kind == AstKind.VariableExpression or expression.base.kind == AstKind.GlobalVariableExpression) then
			push("(", self:unparseExpression(expression.base, tabbing), ")");
		else
			push(self:unparseExpression(expression.base, tabbing));
		end
		push("(");
		for i, arg in ipairs(expression.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(arg, tabbing));
		end
		push(")");
		return joinParts(parts);
	end

	k = AstKind.PassSelfFunctionCallExpression;
	if(expression.kind == k) then
		if not (expression.base.kind == AstKind.IndexExpression or expression.base.kind == AstKind.VariableExpression or expression.base.kind == AstKind.GlobalVariableExpression) then
			push("(", self:unparseExpression(expression.base, tabbing), ")");
		else
			push(self:unparseExpression(expression.base, tabbing));
		end
		push(":", expression.passSelfFunctionName, "(");
		for i, arg in ipairs(expression.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			push(self:unparseExpression(arg, tabbing));
		end
		push(")");
		return joinParts(parts);
	end

	k = AstKind.FunctionLiteralExpression;
	if(expression.kind == k) then
		push("function", "(");
		for i, arg in ipairs(expression.args) do
			if i > 1 then
				push(",", self:optionalWhitespace());
			end
			if(arg.kind == AstKind.VarargExpression) then
				push("...");
			else
				push(self:tagText(arg.symbol.name, arg));
			end
		end
		push(")");
		local bodyCode = self:unparseBlock(expression.body, tabbing);
		push(self:newline(false), bodyCode, self:newline(false),
			self:whitespaceIfNeeded2(bodyCode, self:tabs(tabbing, true)), "end");
		return joinParts(parts);
	end

	k = AstKind.TableConstructorExpression;
	if(expression.kind == k) then
		if(#expression.entries == 0) then return "{}" end;

		local inlineTable = #expression.entries <= 3;
		local tableTabbing = tabbing + 1;

		push("{");
		if inlineTable then
			push(self:optionalWhitespace());
		else
			push(self:optionalWhitespace(self:newline() .. self:tabs(tableTabbing)));
		end

		local p = false;
		for i, entry in ipairs(expression.entries) do
			p = true;
			local sep = self.prettyPrint and "," or (math.random(1, 2) == 1 and "," or ";");
			if i > 1 and not inlineTable then
				push(sep, self:optionalWhitespace(self:newline() .. self:tabs(tableTabbing)));
			elseif i > 1 then
				push(sep, self:optionalWhitespace());
			end
			if(entry.kind == AstKind.KeyedTableEntry) then
				if(entry.key.kind == AstKind.StringExpression and self:isValidIdentifier(entry.key.value)) then
					push(self:tagText(entry.key.value, entry.key));
				else
					push("[", self:unparseExpression(entry.key, tableTabbing), "]");
				end
				push(self:optionalWhitespace(), "=", self:optionalWhitespace(), self:unparseExpression(entry.value, tableTabbing));
			else
				push(self:unparseExpression(entry.value, tableTabbing));
			end
		end

		if inlineTable then
			return joinParts(parts) .. self:optionalWhitespace() .. "}";
		end

		return joinParts(parts) .. self:optionalWhitespace((p and "," or "") .. self:newline() .. self:tabs(tabbing)) .. "}";
	end

	if (self.luaVersion == LuaVersion.LuaU) then
		k = AstKind.IfElseExpression
		if(expression.kind == k) then
			push("if ");
			push(self:unparseExpression(expression.condition));
			push(" then ");
			push(self:unparseExpression(expression.true_value));
			for _, elseifexp in pairs(expression.elseifs) do
				push(" elseif ");
				push(self:unparseExpression(elseifexp.condition));
				push(" then ");
				push(self:unparseExpression(elseifexp.value));
			end
			push(" else ");
			push(self:unparseExpression(expression.false_value));
			return joinParts(parts);
		end
	end

	logger:error(string.format("\\"%s\\" is not a valid unparseable expression", expression.kind));
end

-- Reuse the established grammar renderer. Nested annotations supply origins
-- for punctuation/operators from their enclosing node and for child tokens
-- from the child node; the writer removes them before tokenizing the result.
for _, method in ipairs({'unparseBlock', 'unparseStatement', 'unparseExpression'}) do
	local render = Unparser[method]
	Unparser[method] = function(self, node, ...)
		return self:tagText(render(self, node, ...), node)
	end
end

return Unparser
`,"prometheus.util":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- util.lua
--
-- This Script provides some utility functions for Prometheus.

local function lookupify(tb)
	local tb2 = {};
	for _, v in ipairs(tb) do
		tb2[v] = true
	end
	return tb2
end

local function unlookupify(tb)
	local tb2 = {};
	for v, _ in pairs(tb) do
		table.insert(tb2, v);
	end
	return tb2;
end

local function escape(str)
	return str:gsub(".", function(char)
		local byte = string.byte(char)
		if byte >= 32 and byte <= 126 and char ~= "\\\\" and char ~= "\\"" and char ~= "\\'" then
			return char
		end
		if(char == "\\\\") then
			return "\\\\\\\\";
		end
		if(char == "\\n") then
			return "\\\\n";
		end
		if(char == "\\r") then
			return "\\\\r";
		end
		if(char == "\\"") then
			return "\\\\\\"";
		end
		if(char == "\\'") then
			return "\\\\\\'";
		end
		return string.format("\\\\%03d", byte);
	end)
end

local function chararray(str)
	local tb = {};
	for i = 1, str:len(), 1 do
		table.insert(tb, str:sub(i, i));
	end
	return tb;
end

local function keys(tb)
	local keyset = {}
	local n=0
	for k, _ in pairs(tb) do
		n = n + 1
		keyset[n] = k
	end
	return keyset
end

-- Lua treats CRLF and LFCR as single newline sequences. Callers must
-- consume both bytes together so adjacent pairs cannot overlap.
local function isNewlinePair(first, second)
	return (first == "\\r" and second == "\\n") or (first == "\\n" and second == "\\r")
end

local utf8char;
do
	local string_char = string.char
	function utf8char(cp)
	  if cp < 128 then
		return string_char(cp)
	  end
	  local suffix = cp % 64
	  local c4 = 128 + suffix
	  cp = (cp - suffix) / 64
	  if cp < 32 then
		return string_char(192 + cp, c4)
	  end
	  suffix = cp % 64
	  local c3 = 128 + suffix
	  cp = (cp - suffix) / 64
	  if cp < 16 then
		return string_char(224 + cp, c3, c4)
	  end
	  suffix = cp % 64
	  cp = (cp - suffix) / 64
	  return string_char(240 + cp, 128 + suffix, c3, c4)
	end
  end

local function shuffle(tb)
	for i = #tb, 2, -1 do
		local j = math.random(i)
		tb[i], tb[j] = tb[j], tb[i]
	end
	return tb
end

local function readonly(obj)
	local r = newproxy(true);
	getmetatable(r).__index = obj;
	return r;
end

return {
	lookupify = lookupify,
	unlookupify = unlookupify,
	escape = escape,
	chararray = chararray,
	keys = keys,
	isNewlinePair = isNewlinePair,
	shuffle = shuffle,
	utf8char = utf8char,
	readonly = readonly
}
`,"prometheus.visitast":`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- visitast.lua
--
-- This Script provides a utility function for visiting each node of an AST.

local Ast = require("prometheus.ast");
local util = require("prometheus.util");

local AstKind = Ast.AstKind;
local lookupify = util.lookupify;

local visitAst, visitBlock, visitStatement, visitExpression;

function visitAst(ast, previsit, postvisit, data)
	ast.isAst = true;
	data = data or {};
	data.scopeStack = {};
	data.functionData = {
		depth = 0;
		scope = ast.body.scope;
		node = ast;
	};
	data.scope = ast.globalScope;
	data.globalScope = ast.globalScope;
	if(type(previsit) == "function") then
		local node, skip = previsit(ast, data);
		ast = node or ast;
		if skip then
			return ast;
		end
	end

	-- Is Function Block because global scope is treated like a Function
	ast.body = visitBlock(ast.body, previsit, postvisit, data, true);

	if(type(postvisit) == "function") then
		ast = postvisit(ast, data) or ast;
	end
	return ast;
end

local compundStats = lookupify{
	AstKind.CompoundAddStatement,
	AstKind.CompoundSubStatement,
	AstKind.CompoundMulStatement,
	AstKind.CompoundDivStatement,
	AstKind.CompoundModStatement,
	AstKind.CompoundPowStatement,
	AstKind.CompoundConcatStatement,
}

function visitBlock(block, previsit, postvisit, data, isFunctionBlock)
	block.isBlock = true;
	block.isFunctionBlock = isFunctionBlock or false;
	local parentScope = data.scope;
	data.scope = block.scope;
	local parentBlockData = data.blockData;
	data.blockData = {};
	table.insert(data.scopeStack, block.scope);
	if(type(previsit) == "function") then
		local node, skip = previsit(block, data);
		block = node or block;
		if skip then
			table.remove(data.scopeStack);
			data.scope = parentScope;
			data.blockData = parentBlockData;
			return block
		end
	end

	local i = 1;
	while i <= #block.statements do
		local statement = table.remove(block.statements, i);
		i = i - 1;
		local returnedStatements = {visitStatement(statement, previsit, postvisit, data)};
		for j, statement in ipairs(returnedStatements) do
			i = i + 1;
			table.insert(block.statements, i, statement);
		end
		i = i + 1;
	end

	if(type(postvisit) == "function") then
		block = postvisit(block, data) or block;
	end
	table.remove(data.scopeStack);
	data.scope = parentScope;
	data.blockData = parentBlockData;
	return block;
end

function visitStatement(statement, previsit, postvisit, data)
	statement.isStatement = true;
	if(type(previsit) == "function") then
		local node, skip = previsit(statement, data);
		statement = node or statement;
		if skip then
			return statement;
		end
	end

	-- Visit Child Nodes of Statement
	if(statement.kind == AstKind.ReturnStatement) then
		for i, expression in ipairs(statement.args) do
			statement.args[i] = visitExpression(expression, previsit, postvisit, data);
		end
	elseif(statement.kind == AstKind.PassSelfFunctionCallStatement or statement.kind == AstKind.FunctionCallStatement) then
		statement.base = visitExpression(statement.base, previsit, postvisit, data);
		for i, expression in ipairs(statement.args) do
			statement.args[i] = visitExpression(expression, previsit, postvisit, data);
		end
	elseif(statement.kind == AstKind.AssignmentStatement) then
		for i, primaryExpr in ipairs(statement.lhs) do
			statement.lhs[i] = visitExpression(primaryExpr, previsit, postvisit, data);
		end
		for i, expression in ipairs(statement.rhs) do
			statement.rhs[i] = visitExpression(expression, previsit, postvisit, data);
		end
	elseif(statement.kind == AstKind.FunctionDeclaration or statement.kind == AstKind.LocalFunctionDeclaration) then
		local parentFunctionData = data.functionData;
		data.functionData = {
			depth = parentFunctionData.depth + 1;
			scope = statement.body.scope;
			node = statement;
		};
		statement.body = visitBlock(statement.body, previsit, postvisit, data, true);
		data.functionData = parentFunctionData;
	elseif(statement.kind == AstKind.DoStatement) then
		statement.body = visitBlock(statement.body, previsit, postvisit, data, false);
	elseif(statement.kind == AstKind.WhileStatement) then
		statement.condition = visitExpression(statement.condition, previsit, postvisit, data);
		statement.body = visitBlock(statement.body, previsit, postvisit, data, false);
	elseif(statement.kind == AstKind.RepeatStatement) then
		statement.body = visitBlock(statement.body, previsit, postvisit, data);
		local parentScope = data.scope;
		data.scope = statement.body.scope;
		statement.condition = visitExpression(statement.condition, previsit, postvisit, data);
		data.scope = parentScope;
	elseif(statement.kind == AstKind.ForStatement) then
		statement.initialValue = visitExpression(statement.initialValue, previsit, postvisit, data);
		statement.finalValue = visitExpression(statement.finalValue, previsit, postvisit, data);
		statement.incrementBy = visitExpression(statement.incrementBy, previsit, postvisit, data);
		statement.body = visitBlock(statement.body, previsit, postvisit, data, false);
	elseif(statement.kind == AstKind.ForInStatement) then
		for i, expression in ipairs(statement.expressions) do
			statement.expressions[i] = visitExpression(expression, previsit, postvisit, data);
		end
		statement.body = visitBlock(statement.body, previsit, postvisit, data, false);
	elseif(statement.kind == AstKind.IfStatement) then
		statement.condition = visitExpression(statement.condition, previsit, postvisit, data);
		statement.body = visitBlock(statement.body, previsit, postvisit, data, false);
		for i, eif in ipairs(statement.elseifs) do
			eif.condition = visitExpression(eif.condition, previsit, postvisit, data);
			eif.body = visitBlock(eif.body, previsit, postvisit, data, false);
		end
		if(statement.elsebody) then
			statement.elsebody = visitBlock(statement.elsebody, previsit, postvisit, data, false);
		end
	elseif(statement.kind == AstKind.LocalVariableDeclaration) then
		for i, expression in ipairs(statement.expressions) do
			statement.expressions[i] = visitExpression(expression, previsit, postvisit, data);
		end
	elseif compundStats[statement.kind] then
		statement.lhs = visitExpression(statement.lhs, previsit, postvisit, data);
		statement.rhs = visitExpression(statement.rhs, previsit, postvisit, data);
	end

	if(type(postvisit) == "function") then
		local statements = {postvisit(statement, data)};
		if #statements > 0 then
			return unpack(statements);
		end
	end

	return statement;
end

local binaryExpressions = lookupify{
	AstKind.OrExpression,
	AstKind.AndExpression,
	AstKind.LessThanExpression,
	AstKind.GreaterThanExpression,
	AstKind.LessThanOrEqualsExpression,
	AstKind.GreaterThanOrEqualsExpression,
	AstKind.NotEqualsExpression,
	AstKind.EqualsExpression,
	AstKind.StrCatExpression,
	AstKind.AddExpression,
	AstKind.SubExpression,
	AstKind.MulExpression,
	AstKind.DivExpression,
	AstKind.ModExpression,
	AstKind.PowExpression,
}
function visitExpression(expression, previsit, postvisit, data)
	expression.isExpression = true;
	if(type(previsit) == "function") then
		local node, skip = previsit(expression, data);
		expression = node or expression;
		if skip then
			return expression;
		end
	end

	if(binaryExpressions[expression.kind]) then
		expression.lhs = visitExpression(expression.lhs, previsit, postvisit, data);
		expression.rhs = visitExpression(expression.rhs, previsit, postvisit, data);
	end

	if(expression.kind == AstKind.NotExpression or expression.kind == AstKind.NegateExpression or expression.kind == AstKind.LenExpression) then
		expression.rhs = visitExpression(expression.rhs, previsit, postvisit, data);
	end

	if(expression.kind == AstKind.PassSelfFunctionCallExpression or expression.kind == AstKind.FunctionCallExpression) then
		expression.base = visitExpression(expression.base, previsit, postvisit, data);
		for i, arg in ipairs(expression.args) do
			expression.args[i] = visitExpression(arg, previsit, postvisit, data);
		end
	end

	if(expression.kind == AstKind.FunctionLiteralExpression) then
		local parentFunctionData = data.functionData;
		data.functionData = {
			depth = parentFunctionData.depth + 1;
			scope = expression.body.scope;
			node = expression;
		};
		expression.body = visitBlock(expression.body, previsit, postvisit, data, true);
		data.functionData = parentFunctionData;
	end

	if(expression.kind == AstKind.TableConstructorExpression) then
		for i, entry in ipairs(expression.entries) do
			if entry.kind == AstKind.KeyedTableEntry then
				entry.key = visitExpression(entry.key, previsit, postvisit, data);
			end
			entry.value = visitExpression(entry.value, previsit, postvisit, data);
		end
	end

	if(expression.kind == AstKind.IndexExpression or expression.kind == AstKind.AssignmentIndexing) then
		expression.base = visitExpression(expression.base, previsit, postvisit, data);
		expression.index = visitExpression(expression.index, previsit, postvisit, data);
	end
	if(expression.kind == AstKind.IfElseExpression) then
		expression.condition = visitExpression(expression.condition, previsit, postvisit, data);
		expression.true_value = visitExpression(expression.true_value, previsit, postvisit, data);
		for i, elif in pairs(expression.elseifs) do
			elif.condition = visitExpression(elif.condition, previsit, postvisit, data);
			elif.value = visitExpression(elif.value, previsit, postvisit, data);
		end
		expression.false_value = visitExpression(expression.false_value, previsit, postvisit, data);
	end

	if(type(postvisit) == "function") then
		expression = postvisit(expression, data) or expression;
	end
	return expression;
end

return visitAst;
`,"prometheus.vm.analysis":`-- Adapt the shared lexical analysis to the VM's scope/slot lookup tables.
local analyzeBindings = require('prometheus.bindinganalysis')

return function(ast)
    local bindings = analyzeBindings(ast)
    local analysis = {owners = bindings.owners, captured = {}}
    for symbol in pairs(bindings.captured) do
        local scope, id = symbol.scope, symbol.id
        analysis.captured[scope] = analysis.captured[scope] or {}
        analysis.captured[scope][id] = true
    end
    return analysis
end
`,"prometheus.vm.calls":`-- Common calls and returns pass fixed value lists directly through native Lua.
local Kind = require('prometheus.ast').AstKind
local unpackValues = unpack or table.unpack

return function(Compiler, packList, expandable)
    function Compiler:call(node, count, tail)
        local fn, prefix
        if node.kind == Kind.PassSelfFunctionCallExpression then
            local object = self:expression(node.base, 1)[1]
            local key = self:load(node.passSelfFunctionName)
            fn = self:alloc(); self:emit('GETTABLE', fn, object, key)
            self:free(key)
            prefix = {object}
        else
            fn = self:expression(node.base, 1)[1]
        end

        local arity = #node.args + (prefix and 1 or 0)
        local fixed = arity <= 3 and not expandable(node.args[#node.args])
        local args, registers
        if fixed then
            registers = prefix or {}
            for _, argument in ipairs(node.args) do
                registers[#registers + 1] = self:expression(argument, 1)[1]
            end
            args = registers
        else
            args = packList(self, node.args, prefix)
        end
        local function releaseArguments()
            if fixed then
                for _, register in ipairs(registers) do self:free(register) end
            else
                self:free(args)
            end
            self:free(fn)
        end
        if tail then
            self:emit(fixed and ('TAILCALL' .. arity) or 'TAILCALL', fn, args)
            releaseArguments()
            return {}
        end
        local mode = count == 0 and 0 or (count == 1 and 1 or -1)
        local result = count ~= 0 and self:alloc() or 0
        self:emit(fixed and ('CALL' .. arity) or 'CALL', result, fn, args, mode)
        releaseArguments()
        if count == 0 then return {} end
        if count == -1 or count == 1 then return {result} end
        local results = {}
        for i = 1, count do
            results[i] = self:alloc(); self:emit('TAKE', results[i], result, i)
        end
        self:free(result)
        return results
    end

    function Compiler:fixedReturn(expressions)
        if #expressions > 3 or expandable(expressions[#expressions]) then return false end
        local registers = self:list(expressions, #expressions)
        self:emit('RETURN' .. #registers, unpackValues(registers))
        for _, register in ipairs(registers) do self:free(register) end
        return true
    end
end
`,"prometheus.vm.compiler":`-- Lower scoped AST nodes into function prototypes containing semantic instructions.
local analyze = require('prometheus.vm.analysis')
local opcodes = require('prometheus.vm.opcodes')
local optimize = require('prometheus.vm.optimize')
local Compiler = {}
Compiler.__index = Compiler

function Compiler:new(analysis, node, parent)
    local compiler = setmetatable({
        analysis = analysis, owner = node.body.scope, parent = parent,
        proto = {code = {}, constants = {}, children = {}, captures = {},
            params = {}, vararg = node.kind == 'TopNode', maxRegister = 0},
        locals = {}, upvalues = {}, constantIds = {}, registers = {}, freeRegisters = {},
        scopeStack = {}, loops = {},
    }, self)
    for _, arg in ipairs(node.args or {}) do
        if arg.kind == 'VarargExpression' then
            compiler.proto.vararg = true
        else
            compiler.proto.params[#compiler.proto.params + 1] = {
                compiler:localRegister(arg.scope, arg.id),
                compiler:isCaptured(arg.scope, arg.id),
            }
        end
    end
    return compiler
end

function Compiler:emit(op, ...)
    assert(opcodes[op], 'Unknown VM instruction: ' .. tostring(op))
    local code = self.proto.code
    code[#code + 1] = {opcodes[op], ...}
    return #code
end

function Compiler:position()
    return #self.proto.code + 1
end

function Compiler:patch(index, operand, value)
    self.proto.code[index][operand + 1] = value
end

function Compiler:alloc()
    local register = table.remove(self.freeRegisters)
    if not register then
        register = self.proto.maxRegister + 1
        self.proto.maxRegister = register
    end
    assert(not self.registers[register], 'Register already allocated')
    self.registers[register] = 'temporary'
    return register
end

function Compiler:free(register)
    assert(self.registers[register] == 'temporary', 'Cannot release register ' .. tostring(register))
    self:emit('CLEAR', register)
    self.registers[register] = nil
    self.freeRegisters[#self.freeRegisters + 1] = register
end

function Compiler:localRegister(scope, id)
    assert(self.analysis.owners[scope] == self.owner, 'Local belongs to another function')
    self.locals[scope] = self.locals[scope] or {}
    if not self.locals[scope][id] then
        local register = self:alloc()
        self.registers[register] = 'local'
        self.locals[scope][id] = register
    end
    return self.locals[scope][id]
end

function Compiler:isCaptured(scope, id)
    return not not (self.analysis.captured[scope] and self.analysis.captured[scope][id])
end

function Compiler:constant(value)
    assert(value ~= nil, 'Nil is represented by its own instruction')
    local ids = self.constantIds[type(value)]
    if not ids then ids = {}; self.constantIds[type(value)] = ids end
    -- NaN cannot be a table key; signed zero must not collapse into positive zero.
    local key = value
    if type(value) == 'number' and value == 0 then
        key = 1 / value < 0 and 'negative-zero' or 'positive-zero'
    end
    if value == value and ids[key] then return ids[key] end
    local index = #self.proto.constants + 1
    self.proto.constants[index] = value
    if value == value then ids[key] = index end
    return index
end

function Compiler:load(value)
    local register = self:alloc()
    if value == nil then self:emit('NIL', register)
    elseif type(value) == 'number' and value == 0 and 1 / value < 0 then
        -- Lua 5.1 merges signed-zero literals in one native function's constants.
        -- Materialize the sign with a VM operation so it cannot be lost in emitted data.
        self:emit('LOAD', register, self:constant(0))
        self:emit('NEG', register, register)
    else self:emit('LOAD', register, self:constant(value)) end
    return register
end

function Compiler:capture(scope, id)
    self.upvalues[scope] = self.upvalues[scope] or {}
    local index = self.upvalues[scope][id]
    if index then return index end
    assert(self.parent, 'Unresolved root upvalue')
    local description
    if self.analysis.owners[scope] == self.parent.owner then
        assert(self:isCaptured(scope, id), 'Captured local missing analysis')
        description = {0, self.parent:localRegister(scope, id)}
    else
        description = {1, self.parent:capture(scope, id)}
    end
    index = #self.proto.captures + 1
    self.proto.captures[index] = description
    self.upvalues[scope][id] = index
    return index
end

function Compiler:readVariable(scope, id)
    local register = self:alloc()
    if scope.isGlobal then
        self:emit('GLOBAL', register, self:constant(scope.variables[id]))
    elseif self.analysis.owners[scope] == self.owner then
        self:emit(self:isCaptured(scope, id) and 'GETCELL' or 'MOVE',
            register, self:localRegister(scope, id))
    else self:emit('GETUP', register, self:capture(scope, id)) end
    return register
end

function Compiler:writeVariable(scope, id, source)
    if scope.isGlobal then
        self:emit('SETGLOBAL', self:constant(scope.variables[id]), source)
    elseif self.analysis.owners[scope] == self.owner then
        self:emit(self:isCaptured(scope, id) and 'SETCELL' or 'MOVE',
            self:localRegister(scope, id), source)
    else self:emit('SETUP', self:capture(scope, id), source) end
end

function Compiler:initVariable(scope, id, source)
    self:emit(self:isCaptured(scope, id) and 'CELL' or 'MOVE',
        self:localRegister(scope, id), source or 0)
end

function Compiler:finish(node)
    self:block(node.body)
    self:emit('RETURN0')
    return self.proto
end

function Compiler:functionLiteral(node)
    local child = Compiler:new(self.analysis, node, self)
    local proto = child:finish(node)
    local children = self.proto.children
    children[#children + 1] = proto
    local register = self:alloc()
    self:emit('CLOSURE', register, #children)
    return register
end

function Compiler:compile(ast)
    local compiler = Compiler:new(analyze(ast), ast)
    return optimize(compiler:finish(ast))
end

require('prometheus.vm.expressions')(Compiler)
require('prometheus.vm.statements')(Compiler)
return Compiler
`,"prometheus.vm.data":`-- Scatter the emitted table graph; rebuild ordinary tables once before VM startup.
local Ast = require('prometheus.ast')
local Unparser = require('prometheus.unparser')
local Enums = require('prometheus.enums')
local shuffle = require('prometheus.util').shuffle
local Data = {}

Data.rebuild = [=[
local function rebuild(shards, count, root)
    local tables = {}
    for i = 1, count do tables[i] = {} end
    for i = 1, #shards do
        local shard = shards[i]
        for j = 1, #shard do
            local record = shard[j]
            local value = record[3]
            if record[4] then value = tables[value] end
            tables[record[1]][record[2]] = value
        end
        shards[i] = nil
    end
    return tables[root]
end
]=]

function Data.encode(proto, layout)
    local function prototype(value)
        local result, code, children = {}, {}, {}
        for i, instruction in ipairs(value.code) do
            code[i] = layout:encode(instruction)
        end
        for i, child in ipairs(value.children) do children[i] = prototype(child) end
        result[layout.fields.code] = code
        result[layout.fields.children] = children
        for _, name in ipairs({'constants', 'captures', 'params', 'vararg', 'maxRegister'}) do
            result[layout.fields[name]] = value[name]
        end
        return result
    end
    local root = {prototype(proto)}
    local tables, indices, keys = {}, {}, {}
    local function collect(value)
        if indices[value] then return end
        tables[#tables + 1] = value
        indices[value] = #tables
        local sorted = {}
        for key in pairs(value) do sorted[#sorted + 1] = key end
        table.sort(sorted)
        keys[value] = sorted
        for _, key in ipairs(sorted) do
            if type(value[key]) == 'table' then collect(value[key]) end
        end
    end
    collect(root)
    local ids = {}
    for i = 1, #tables do ids[i] = i end
    shuffle(ids)
    local unparser = Unparser:new({LuaVersion = Enums.LuaVersion.Lua51})
    local records = {}
    for i, value in ipairs(tables) do
        for _, key in ipairs(keys[value]) do
            local entry, reference = value[key], ''
            if type(entry) == 'table' then
                entry, reference = ids[indices[entry]], ',1'
            end
            local literal = unparser:unparseExpression(Ast.ConstantNode(entry), 0)
            records[#records + 1] = '{' .. ids[i] .. ',' .. key .. ',' .. literal .. reference .. '}'
        end
    end
    shuffle(records)
    local shards = {}
    local count = math.random(3, 5)
    for i = 1, count do shards[i] = {} end
    for i, record in ipairs(records) do
        local shard = shards[(i - 1) % count + 1]
        shard[#shard + 1] = record
    end
    for i, shard in ipairs(shards) do shards[i] = '{' .. table.concat(shard, ',') .. '}' end
    return '{' .. table.concat(shards, ',') .. '}', #tables, ids[indices[root]]
end

return Data
`,"prometheus.vm.emit":`-- Emit scattered data, startup reconstruction, and a generated interpreter.
local Parser = require('prometheus.parser')
local Enums = require('prometheus.enums')
local Runtime = require('prometheus.vm.runtime')
local Layout = require('prometheus.vm.layout')
local Data = require('prometheus.vm.data')
local Source = require('prometheus.source')
local Emit = {}

function Emit.source(proto, layout)
    layout = layout or Layout.new()
    local data, tables, root = Data.encode(proto, layout)
    local initializer = 'rebuild(' .. data .. ',' .. tables .. ',' .. root .. ')'
    local source, count = Runtime.build(layout):gsub('__PROTOTYPES__', function() return initializer end)
    assert(count == 1, 'Runtime template must contain one prototype marker')
    return Data.rebuild .. source
end

function Emit.ast(proto)
    local source = Emit.source(proto)
    local ast = Parser:new({LuaVersion = Enums.LuaVersion.Lua51}):parse(source, Source.internal('VM', source))
    local invocation = ast.body.statements[#ast.body.statements].args[1]
    ast.vmRuntime = invocation.base
    -- Only the large shard literal stays native. Cff protects the reconstruction call/helper.
    ast.vmData = invocation.args[1].args[1]
    return ast
end

return Emit
`,"prometheus.vm.expressions":`local Ast = require("prometheus.ast")
local Kind = Ast.AstKind
local compileTable = require("prometheus.vm.expressions_tables")

local binary = {
	[Kind.AddExpression] = "ADD", [Kind.SubExpression] = "SUB",
	[Kind.MulExpression] = "MUL", [Kind.DivExpression] = "DIV",
	[Kind.ModExpression] = "MOD", [Kind.PowExpression] = "POW",
	[Kind.StrCatExpression] = "CONCAT", [Kind.LessThanExpression] = "LT",
	[Kind.LessThanOrEqualsExpression] = "LE", [Kind.GreaterThanExpression] = "GT",
	[Kind.GreaterThanOrEqualsExpression] = "GE", [Kind.EqualsExpression] = "EQ",
	[Kind.NotEqualsExpression] = "NE",
}
local unary = {
	[Kind.NotExpression] = "NOT", [Kind.NegateExpression] = "NEG",
	[Kind.LenExpression] = "LEN",
}

local function install(Compiler)
	local function load(self, value)
		return self:load(value)
	end

	local function numberValue(value)
		if type(value) ~= "string" then return value end
		local prefix = value:sub(1, 2):lower()
		if prefix == "0b" then
			local result = 0
			for i = 3, #value do
				local digit = value:sub(i, i)
				assert(digit == "0" or digit == "1", "invalid binary number: " .. value)
				result = result * 2 + (digit == "1" and 1 or 0)
			end
			return result
		end
		local number = tonumber(value)
		assert(number ~= nil, "invalid numeric literal: " .. value)
		return number
	end

	local function packed(self, regs, tail)
		local result = self:alloc()
		self:emit("ARGS", result, regs, tail or 0)
		return result
	end

	local function expandable(node)
		if not node or node.isParenthesizedExpression then return false end
		return node.kind == Kind.FunctionCallExpression
			or node.kind == Kind.PassSelfFunctionCallExpression
			or node.kind == Kind.VarargExpression
	end

	local function packList(self, expressions, prefix)
		local regs = {}
		for i, reg in ipairs(prefix or {}) do regs[i] = reg end
		local tail = 0
		for i, node in ipairs(expressions) do
			if i == #expressions and expandable(node) then
				if node.kind == Kind.VarargExpression then
					tail = self:alloc()
					self:emit("VARARG", tail)
				else
					tail = self:call(node, -1)[1]
				end
			else
				regs[#regs + 1] = self:expression(node, 1)[1]
			end
		end
		local result = packed(self, regs, tail)
		for _, reg in ipairs(regs) do self:free(reg) end
		if tail ~= 0 then self:free(tail) end
		return result
	end

	local function scalar(self, node)
		local kind = node.kind
		if kind == Kind.NilExpression then
			local reg = self:alloc(); self:emit("NIL", reg); return reg
		elseif kind == Kind.NumberExpression then
			return load(self, numberValue(node.value))
		elseif kind == Kind.BooleanExpression or kind == Kind.StringExpression then
			return load(self, node.value)
		elseif kind == Kind.VariableExpression or kind == Kind.GlobalVariableExpression then
			return self:readVariable(node.scope, node.id)
		elseif kind == Kind.VarargExpression then
			local tuple = self:alloc(); self:emit("VARARG", tuple)
			local reg = self:alloc(); self:emit("TAKE", reg, tuple, 1)
			self:free(tuple); return reg
		elseif kind == Kind.IndexExpression then
			local base = self:expression(node.base, 1)[1]
			local key = self:expression(node.index, 1)[1]
			local result = self:alloc(); self:emit("GETTABLE", result, base, key)
			self:free(key); self:free(base); return result
		elseif binary[kind] then
			local left = self:expression(node.lhs, 1)[1]
			local right = self:expression(node.rhs, 1)[1]
			local result = self:alloc(); self:emit(binary[kind], result, left, right)
			self:free(right); self:free(left); return result
		elseif unary[kind] then
			local source = self:expression(node.rhs, 1)[1]
			local result = self:alloc(); self:emit(unary[kind], result, source)
			self:free(source); return result
		elseif kind == Kind.AndExpression or kind == Kind.OrExpression then
			local left = self:expression(node.lhs, 1)[1]
			local result = self:alloc(); self:emit("MOVE", result, left)
			local branch = self:emit(kind == Kind.AndExpression and "JFALSE" or "JTRUE", left, 0)
			self:free(left)
			local right = self:expression(node.rhs, 1)[1]
			self:emit("MOVE", result, right); self:free(right)
			local endJump = self:emit("JMP", 0)
			local skipped = self:position()
			self:emit("CLEAR", left)
			local finish = self:position()
			self:patch(branch, 2, skipped)
			self:patch(endJump, 1, finish)
			return result
		elseif kind == Kind.IfElseExpression then
			local result = self:alloc()
			local endJumps = {}
			local condition = self:expression(node.condition, 1)[1]
			local nextBranch = self:emit("JFALSE", condition, 0); self:free(condition)
			local value = self:expression(node.true_value, 1)[1]
			self:emit("MOVE", result, value); self:free(value)
			endJumps[#endJumps + 1] = self:emit("JMP", 0)
			local falseStart = self:position()
			self:patch(nextBranch, 2, falseStart)
			self:emit("CLEAR", condition)
			for _, clause in ipairs(node.elseifs or {}) do
				condition = self:expression(clause.condition, 1)[1]
				nextBranch = self:emit("JFALSE", condition, 0); self:free(condition)
				value = self:expression(clause.value, 1)[1]
				self:emit("MOVE", result, value); self:free(value)
				endJumps[#endJumps + 1] = self:emit("JMP", 0)
				falseStart = self:position()
				self:patch(nextBranch, 2, falseStart)
				self:emit("CLEAR", condition)
			end
			value = self:expression(node.false_value, 1)[1]
			self:emit("MOVE", result, value); self:free(value)
			local finish = self:position()
			for _, jump in ipairs(endJumps) do self:patch(jump, 1, finish) end
			return result
		elseif kind == Kind.FunctionLiteralExpression then
			return self:functionLiteral(node)
		elseif kind == Kind.TableConstructorExpression then
			return compileTable(self, node)
		elseif kind == Kind.FunctionCallExpression or kind == Kind.PassSelfFunctionCallExpression then
			return self:call(node, 1)[1]
		end
		error("unsupported expression kind: " .. tostring(kind))
	end

	function Compiler:expression(node, count)
		count = count == nil and 1 or count
		local forceScalarPack = count == -1 and node.isParenthesizedExpression
		if forceScalarPack then count = 1 end
		if count == 0 then
			if node.kind == Kind.FunctionCallExpression or node.kind == Kind.PassSelfFunctionCallExpression then
				self:call(node, 0)
			else
				self:free(scalar(self, node))
			end
			return {}
		end
		if node.kind == Kind.FunctionCallExpression or node.kind == Kind.PassSelfFunctionCallExpression then
			local results = self:call(node, count)
			if forceScalarPack then
				local tuple = packed(self, {results[1]}, 0)
				self:free(results[1])
				return {tuple}
			end
			return results
		end
		if node.kind == Kind.VarargExpression and count ~= 1 then
			local tuple = self:alloc(); self:emit("VARARG", tuple)
			if count == -1 then return {tuple} end
			local results = {}
			for i = 1, count do
				results[i] = self:alloc(); self:emit("TAKE", results[i], tuple, i)
			end
			self:free(tuple); return results
		end
		local value = scalar(self, node)
		if forceScalarPack then
			local tuple = packed(self, {value}, 0)
			self:free(value)
			return {tuple}
		end
		if count == -1 then
			local tuple = packed(self, {value}, 0)
			self:free(value)
			return {tuple}
		end
		local results = {value}
		while #results < count do
			local nilReg = self:alloc(); self:emit("NIL", nilReg)
			results[#results + 1] = nilReg
		end
		return results
	end

	function Compiler:list(expressions, count)
		expressions = expressions or {}
		if count == 0 then
			for _, node in ipairs(expressions) do self:expression(node, 0) end
			return {}
		end
		if count ~= nil then
			local results = {}
			for i, node in ipairs(expressions) do
				local remaining = count - #results
				if remaining <= 0 then
					self:expression(node, 0)
				elseif i == #expressions and expandable(node) then
					for _, register in ipairs(self:expression(node, remaining)) do
						results[#results + 1] = register
					end
				else
					results[#results + 1] = self:expression(node, 1)[1]
				end
			end
			while #results < count do results[#results + 1] = self:load(nil) end
			return results
		end
		local tuple = packList(self, expressions)
		return {tuple}
	end

	require('prometheus.vm.calls')(Compiler, packList, expandable)
end

return install
`,"prometheus.vm.expressions_tables":`local Ast = require("prometheus.ast")
local Kind = Ast.AstKind

local function expandable(node)
	return node and not node.isParenthesizedExpression and
		(node.kind == Kind.FunctionCallExpression or
		 node.kind == Kind.PassSelfFunctionCallExpression or
		 node.kind == Kind.VarargExpression)
end

local function packed(self, registers, tail)
	local snapshot = {}
	for i, register in ipairs(registers) do snapshot[i] = register end
	local tuple = self:alloc()
	self:emit("ARGS", tuple, snapshot, tail or 0)
	return tuple
end

local function flush(self, tableReg, registers, firstIndex)
	if #registers == 0 then return end
	local tuple = packed(self, registers, 0)
	self:emit("EXPAND", tableReg, firstIndex, tuple)
	self:free(tuple)
	for _, register in ipairs(registers) do self:free(register) end
	for i = #registers, 1, -1 do registers[i] = nil end
end

return function(self, node)
	local tableReg = self:alloc()
	self:emit("TABLE", tableReg)
	local arrayIndex, batchStart, batch = 1, 1, {}
	for index, entry in ipairs(node.entries) do
		if entry.kind == Kind.TableEntry then
			if index == #node.entries and expandable(entry.value) then
				local tail
				if entry.value.kind == Kind.VarargExpression then
					tail = self:alloc()
					self:emit("VARARG", tail)
				else
					tail = self:call(entry.value, -1)[1]
				end
				local tuple = packed(self, batch, tail)
				self:emit("EXPAND", tableReg, batchStart, tuple)
				self:free(tuple)
				for _, register in ipairs(batch) do self:free(register) end
				for i = #batch, 1, -1 do batch[i] = nil end
				self:free(tail)
			else
				local value = self:expression(entry.value, 1)[1]
				batch[#batch + 1] = value
				arrayIndex = arrayIndex + 1
				if #batch == 1 then batchStart = arrayIndex - 1 end
				if #batch == 50 then
					flush(self, tableReg, batch, batchStart)
					batchStart = arrayIndex
				end
			end
		else
			local key = self:expression(entry.key, 1)[1]
			local value = self:expression(entry.value, 1)[1]
			self:emit("SETTABLE", tableReg, key, value)
			self:free(value)
			self:free(key)
		end
	end
	flush(self, tableReg, batch, batchStart)
	return tableReg
end
`,"prometheus.vm.flatten":`-- Flatten a generated interpreter without virtualizing its large data initializer.
local Ast = require('prometheus.ast')
local visitast = require('prometheus.visitast')
local CffCompiler = require('prometheus.cff.compiler')
local analyzeBindings = require('prometheus.bindinganalysis')

local function externalVariables(ast, runtime)
    local owned, variables, seen = {}, {}, {}
    local wrapper = Ast.TopNode(Ast.Block({Ast.ReturnStatement({runtime})}))
    visitast(wrapper, function(node)
        if node.kind == 'Block' and node.scope then owned[node.scope] = true end
    end)
    local writes = false
    visitast(wrapper, function(node)
        local kind = node.kind
        if kind == 'VariableExpression' or kind == 'GlobalVariableExpression'
            or kind == 'AssignmentVariable' or kind == 'AssignmentGlobalVariable'
            or kind == 'FunctionDeclaration' then
            local scope = node.scope
            if scope and not scope.isGlobal and not owned[scope] then
                if kind == 'AssignmentVariable' or kind == 'AssignmentGlobalVariable'
                    or (kind == 'FunctionDeclaration' and #node.indices == 0) then
                    writes = true
                end
                seen[scope] = seen[scope] or {}
                if not seen[scope][node.id] then
                    variables[#variables + 1] = node.symbol
                    seen[scope][node.id] = true
                end
            end
        end
    end)
    -- A value prefix preserves shared tables/functions, but cannot forward writes
    -- to an outer lexical local. Use the ordinary compiler in that uncommon case.
    return variables, writes
end

return function(ast)
    analyzeBindings(ast)
    local runtime = ast.vmRuntime
    local variables, writes = externalVariables(ast, runtime)
    if writes then return nil end
    -- Give standalone captures fresh parameter bindings. The forwarding reads
    -- below still point to the actual outer symbols, without textual rebinding.
    local parameters, replacements = {}, {}
    local forwarded = {}
    for i, symbol in ipairs(variables) do
        local parameter = Ast.LocalSymbol('runtime_capture_' .. i)
        parameters[i], replacements[symbol] = parameter, parameter
        forwarded[i] = Ast.VariableExpression(symbol)
    end
    forwarded[#forwarded + 1] = Ast.VarargExpression()
    local wrapper = Ast.TopNode(Ast.Block({Ast.ReturnStatement({runtime})}))
    visitast(wrapper, nil, function(node)
        local parameter = replacements[node.symbol]
        if parameter then
            if node.kind == 'VariableExpression' then return Ast.VariableExpression(parameter) end
            if node.kind == 'FunctionDeclaration' then node.symbol = parameter end
        end
    end)
    local statements, arguments = {}, {Ast.VarargExpression()}
    if #parameters > 0 then
        statements[1] = Ast.LocalVariableDeclaration(parameters, {Ast.VarargExpression()})
        arguments = {Ast.FunctionCallExpression(Ast.GlobalVariableExpression('select'), {
            Ast.NumberExpression(#parameters + 1), Ast.VarargExpression(),
        })}
    end
    statements[#statements + 1] = Ast.ReturnStatement({Ast.FunctionCallExpression(runtime, arguments)})
    local standalone = Ast.TopNode(Ast.Block(statements))
    local flattened = CffCompiler:new():compile(standalone)
    local replacement = Ast.FunctionLiteralExpression({Ast.VarargExpression()}, Ast.Block({
        Ast.ReturnStatement({Ast.FunctionCallExpression(
            Ast.FunctionLiteralExpression({Ast.VarargExpression()}, flattened.body), forwarded)}),
    }))
    visitast(ast, function(node)
        if node == runtime then return replacement, true end
    end)
    ast.vmRuntime = replacement
    analyzeBindings(ast)
    return ast
end
`,"prometheus.vm.layout":`-- Choose instruction encoding and metadata keys per VM. Compiler IR stays semantic.
local opcodes = require('prometheus.vm.opcodes')
local shuffle = require('prometheus.util').shuffle
local fields = {'code', 'constants', 'captures', 'params', 'vararg', 'maxRegister', 'children'}
local Layout = {}
Layout.__index = Layout

function Layout.new()
    local entries, ids = {}, {}
    for name, id in pairs(opcodes) do
        entries[#entries + 1] = {name = name, id = id}
    end
    table.sort(entries, function(left, right) return left.id < right.id end)
    for i = 1, #entries do ids[i] = i end
    shuffle(ids)
    local layout = setmetatable({opcodes = {}, ids = {},
        operands = shuffle({2, 3, 4, 5})}, Layout)
    for i, entry in ipairs(entries) do
        layout.opcodes[entry.name] = ids[i]
        layout.ids[entry.id] = ids[i]
    end
    layout.fields = {}
    local used = {}
    for _, name in ipairs(fields) do
        local key
        repeat key = math.random(1024, 16777215) until not used[key]
        used[key] = true
        layout.fields[name] = key
    end
    -- Counted tuples also contain positive array indices, so keep metadata negative.
    layout.countKey = -math.random(1024, 16777215)
    return layout
end

function Layout:encode(instruction)
    local encoded = {self.ids[instruction[1]] or instruction[1]}
    local length = 1
    for operand = 2, #instruction do
        local slot = assert(self.operands[operand - 1], 'Missing VM operand slot')
        encoded[slot] = instruction[operand]
        length = math.max(length, slot)
    end
    return encoded, length
end

return Layout
`,"prometheus.vm.opcodes":`-- Semantic instruction IDs for compiler IR. Emission assigns randomized IDs.
local names = {
    'LOAD', 'NIL', 'MOVE', 'CLEAR', 'CELL', 'GETCELL', 'SETCELL',
    'GETUP', 'SETUP', 'GLOBAL', 'SETGLOBAL', 'GETTABLE', 'SETTABLE',
    'TABLE', 'EXPAND', 'ARGS', 'TAKE', 'VARARG', 'CALL', 'RETURN',
    'TAILCALL', 'CLOSURE', 'JMP', 'JFALSE', 'JTRUE',
    'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'POW', 'CONCAT',
    'LT', 'LE', 'GT', 'GE', 'EQ', 'NE', 'NOT', 'NEG', 'LEN',
    'FORPREP', 'FORCHECK',
    'CLEARS', 'CALL0', 'CALL1', 'CALL2', 'CALL3',
    'TAILCALL0', 'TAILCALL1', 'TAILCALL2', 'TAILCALL3',
    'RETURN0', 'RETURN1', 'RETURN2', 'RETURN3',
}
local opcodes = {}
for id, name in ipairs(names) do opcodes[name] = id end
return opcodes
`,"prometheus.vm.optimize":`-- Conservative, basic-block-local peephole passes for VM prototypes.
local opcodes = require('prometheus.vm.opcodes')
local names = {}
for name, id in pairs(opcodes) do names[id] = name end

local function name(ins) return names[ins[1]] end
local function copy(ins)
    local result = {}
    for i = 1, #ins do result[i] = ins[i] end
    return result
end
local function isUnary(op) return op == 'NOT' or op == 'NEG' or op == 'LEN' end
local function isBinary(op)
    return op == 'ADD' or op == 'SUB' or op == 'MUL' or op == 'DIV'
        or op == 'MOD' or op == 'POW' or op == 'CONCAT' or op == 'LT'
        or op == 'LE' or op == 'GT' or op == 'GE' or op == 'EQ' or op == 'NE'
end
local function producer(ins)
    local op = name(ins)
    if op == 'LOAD' or op == 'NIL' or op == 'GLOBAL' or op == 'GETUP'
        or op == 'GETCELL' or op == 'GETTABLE' or op == 'NOT' or op == 'NEG'
        or op == 'LEN' or isBinary(op) then return ins[2] end
    if op == 'CALL' or op == 'CALL0' or op == 'CALL1' or op == 'CALL2' or op == 'CALL3' then
        if ins[5] == 1 then return ins[2] end
    end
end
local function terminal(op)
    return op == 'JMP' or op == 'RETURN' or op == 'TAILCALL'
        or op == 'RETURN0' or op == 'RETURN1' or op == 'RETURN2' or op == 'RETURN3'
        or op == 'TAILCALL0' or op == 'TAILCALL1' or op == 'TAILCALL2' or op == 'TAILCALL3'
end

-- Track only values proven nil. An unknown writer invalidates the proof.
local function updateNil(state, ins)
    local op = name(ins)
    if op == 'CLEAR' then state[ins[2]] = true; return end
    if op == 'CLEARS' then
        for _, reg in ipairs(ins[2] or {}) do state[reg] = true end
        return
    end
    if op == 'NIL' then state[ins[2]] = true; return end
    if op == 'MOVE' then
        state[ins[2]] = state[ins[3]] and true or nil
        return
    end
    if op == 'JTRUE' or op == 'JFALSE' then state[ins[2]] = true; return end
    if op == 'FORPREP' then state[ins[2]], state[ins[3]], state[ins[4]] = nil, nil, nil; return end
    if op == 'FORCHECK' then state[ins[2]] = nil; return end
    if op == 'EXPAND' then return end -- Writes table fields, not VM registers.
    local writes = op == 'LOAD' or op == 'NIL' or op == 'MOVE' or op == 'CELL'
        or op == 'GETCELL' or op == 'GETUP' or op == 'GLOBAL' or op == 'GETTABLE'
        or op == 'TABLE' or op == 'ARGS' or op == 'TAKE' or op == 'VARARG'
        or op == 'CLOSURE' or isUnary(op) or isBinary(op)
    if op == 'CALL' or op == 'CALL0' or op == 'CALL1' or op == 'CALL2' or op == 'CALL3' then
        if ins[5] == 0 then return end
        state[ins[2]] = nil; return
    end
    if writes then state[ins[2]] = nil; return end
    if op == 'JMP' or op == 'SETCELL' or op == 'SETUP' or op == 'SETGLOBAL'
        or op == 'SETTABLE' or op == 'TAILCALL' or op == 'TAILCALL0'
        or op == 'TAILCALL1' or op == 'TAILCALL2' or op == 'TAILCALL3'
        or op == 'RETURN' or op == 'RETURN0' or op == 'RETURN1'
        or op == 'RETURN2' or op == 'RETURN3' then return end
    for reg in pairs(state) do state[reg] = nil end
end

local function initialNil(proto, first)
    local state = {}
    if first == 1 then
        -- A back edge to the first block can carry values from an earlier pass.
        for _, instruction in ipairs(proto.code) do
            local op = name(instruction)
            if (op == 'JMP' and instruction[2] == 1)
                or ((op == 'JTRUE' or op == 'JFALSE') and instruction[3] == 1) then
                return state
            end
        end
        for reg = 1, proto.maxRegister or 0 do state[reg] = true end
        for _, param in ipairs(proto.params or {}) do state[param[1]] = nil end
    end
    return state
end
local function rewriteBlock(block, proto)
    local result, state, i = {}, initialNil(proto, block[1].pc), 1
    local function emit(item)
        result[#result + 1] = item
        updateNil(state, item.ins)
    end
    while i <= #block do
        local item, ins = block[i], block[i].ins
        local dst = producer(ins)
        if dst and state[dst] then
            local moveAt = i + 1
            while moveAt <= #block and name(block[moveAt].ins) == 'CLEAR' do
                moveAt = moveAt + 1
            end
            if moveAt <= #block and name(block[moveAt].ins) == 'MOVE'
                and block[moveAt].ins[3] == dst then
                local target, ok = block[moveAt].ins[2], true
                if target == dst then ok = false end
                for j = i + 1, moveAt - 1 do
                    local reg = block[j].ins[2]
                    if reg == dst or reg == target then ok = false end
                end
                local last, found = moveAt + 1, false
                while ok and last <= #block and name(block[last].ins) == 'CLEAR' do
                    local reg = block[last].ins[2]
                    if reg == target then ok = false end
                    if reg == dst then found = true; break end
                    last = last + 1
                end
                if ok and found then
                    local changed = copy(ins); changed[2] = target
                    emit({pc = item.pc, ins = changed})
                    for j = i + 1, moveAt - 1 do emit(block[j]) end
                    for j = moveAt + 1, last do
                        if block[j].ins[2] ~= dst then emit(block[j]) end
                    end
                    i = last + 1
                else
                    emit(item); i = i + 1
                end
            else
                emit(item); i = i + 1
            end
        elseif name(ins) == 'MOVE' then
            local temp, source = ins[2], ins[3]
            local consumer = i + 1
            if temp ~= source and state[temp] then
                while consumer <= #block do
                    local pure = name(block[consumer].ins)
                    if pure ~= 'LOAD' and pure ~= 'NIL' then break end
                    local written = block[consumer].ins[2]
                    if written == temp or written == source then break end
                    consumer = consumer + 1
                end
                if consumer <= #block then
                    local use, useOp = block[consumer].ins, name(block[consumer].ins)
                    local used = isUnary(useOp) and use[3] == temp
                        or isBinary(useOp) and (use[3] == temp or use[4] == temp)
                    if used and use[2] ~= temp then
                        local last, found = consumer + 1, false
                        while last <= #block and name(block[last].ins) == 'CLEAR' do
                            if block[last].ins[2] == temp then found = true; break end
                            last = last + 1
                        end
                        if found then
                            -- The removed MOVE's destination is known nil and stays nil.
                            for j = i + 1, consumer - 1 do emit(block[j]) end
                            local changed = copy(use)
                            if changed[3] == temp then changed[3] = source end
                            if changed[4] == temp then changed[4] = source end
                            emit({pc = block[consumer].pc, ins = changed})
                            for j = consumer + 1, last do
                                if block[j].ins[2] ~= temp then emit(block[j]) end
                            end
                            i = last + 1
                        else
                            emit(item); i = i + 1
                        end
                    else
                        emit(item); i = i + 1
                    end
                else
                    emit(item); i = i + 1
                end
            else
                emit(item); i = i + 1
            end
        else
            emit(item); i = i + 1
        end
    end
    return result
end

local function compactBlock(block, proto, output)
    local state = initialNil(proto, block[1].pc)
    local pending = {}
    local function flush()
        if #pending > 0 then
            if #pending > 1 and opcodes.CLEARS then
                local regs, pcs = {}, {}
                for _, item in ipairs(pending) do regs[#regs + 1] = item.ins[2]; pcs[#pcs + 1] = item.pc end
                output[#output + 1] = {ins = {opcodes.CLEARS, regs}, pcs = pcs}
            else
                for _, item in ipairs(pending) do output[#output + 1] = {ins = item.ins, pcs = {item.pc}} end
            end
            pending = {}
        end
    end
    for _, item in ipairs(block) do
        local ins = item.ins
        if name(ins) == 'CLEAR' then
            local reg = ins[2]
            if not state[reg] then pending[#pending + 1] = item; state[reg] = true end
        else
            flush()
            updateNil(state, ins)
            output[#output + 1] = {ins = ins, pcs = {item.pc}}
        end
    end
    flush()
end

local function optimizeCode(proto)
    local code, count = proto.code, #proto.code
    if count == 0 then return end
    local leaders = {[1] = true, [count + 1] = true}
    for pc, ins in ipairs(code) do
        local op = name(ins)
        if op == 'JMP' then
            leaders[pc + 1] = true; leaders[ins[2]] = true
        elseif op == 'JTRUE' or op == 'JFALSE' then
            leaders[pc + 1] = true; leaders[ins[3]] = true
        elseif terminal(op) then leaders[pc + 1] = true end
    end
    local starts = {}
    for pc = 1, count + 1 do if leaders[pc] then starts[#starts + 1] = pc end end
    local output, oldToNew = {}, {}
    for b = 1, #starts - 1 do
        local first, last = starts[b], starts[b + 1] - 1
        local block = {}
        for pc = first, last do block[#block + 1] = {pc = pc, ins = code[pc]} end
        block = rewriteBlock(block, proto)
        local before = #output
        compactBlock(block, proto, output)
        -- Map retained and batched original instructions to their emitted PC.
        for index = before + 1, #output do
            local entry = output[index]
            for _, pc in ipairs(entry.pcs) do oldToNew[pc] = index end
        end
        local nextPc = #output + 1
        for pc = last, first, -1 do
            if oldToNew[pc] then nextPc = oldToNew[pc] else oldToNew[pc] = nextPc end
        end
    end
    oldToNew[count + 1] = #output + 1
    for _, entry in ipairs(output) do
        local ins, op = entry.ins, name(entry.ins)
        if op == 'JMP' then ins[2] = oldToNew[ins[2]]
        elseif op == 'JTRUE' or op == 'JFALSE' then ins[3] = oldToNew[ins[3]] end
    end
    local compact = {}
    for _, entry in ipairs(output) do compact[#compact + 1] = entry.ins end
    proto.code = compact
end

local function optimize(proto)
    for _, child in ipairs(proto.children or {}) do optimize(child) end
    optimizeCode(proto)
    return proto
end

return optimize
`,"prometheus.vm.runtime":`-- Builds the Lua 5.1 runtime used by the bytecode emitter. The emitter replaces
-- __PROTOTYPES__ with the startup reconstruction call before parsing the source.
local dispatch = require("prometheus.vm.runtime_dispatch")
local Layout = require("prometheus.vm.layout")

local Runtime = {}

-- Do not query \`getfenv(wrapper)\` from the wrapper body: that self-reference
-- forms a closure cycle that Cff can keep alive after the wrapper is discarded.
local template = [=[
return (function(prototypes, ...)
local nativeGetfenv, nativeSetfenv = getfenv, setfenv
local nativeUnpack = unpack or table.unpack
local nativeTonumber, nativeError = tonumber, error
local nativeSelect, nativeIpairs = select, ipairs

local function pack(...)
    return { [__COUNT_KEY__] = nativeSelect("#", ...), ... }
end

local make

local function loop(P, U, Env, R, V)
    local code, K = P[__FIELD_code__], P[__FIELD_constants__]
    local pc = 1
    local I, opcode, a, b, c, d, x, y, z
    while true do
        I = code[pc]
        pc = pc + 1
        opcode = I[1]
        __FETCH_OPERANDS__
        __DISPATCH__
        I, opcode, a, b, c, d, x, y, z = nil, nil, nil, nil, nil, nil, nil, nil, nil
    end
end

local function start(P, U, Env, ...)
    local R
    local params = P[__FIELD_params__]
    local V
    if not P[__FIELD_vararg__] and #params <= 3 then
        R = {}
        local argc = nativeSelect("#", ...)
        for i = 1, #params do
            local param = params[i]
            local value
            if i <= argc then value = nativeSelect(i, ...) end
            if param[2] then
                R[param[1]] = { value }
            else
                R[param[1]] = value
            end
        end
    else
        local incoming = pack(...)
        R = {}
        for i = 1, #params do
            local param = params[i]
            local value = incoming[i]
            if param[2] then
                R[param[1]] = { value }
            else
                R[param[1]] = value
            end
        end
        V = { [__COUNT_KEY__] = 0 }
        if P[__FIELD_vararg__] then
            local first = #params + 1
            if incoming[__COUNT_KEY__] > #params then
                V[__COUNT_KEY__] = incoming[__COUNT_KEY__] - #params
            end
            for i = 1, V[__COUNT_KEY__] do
                V[i] = incoming[first + i - 1]
            end
        end
        incoming = nil
    end
    return loop(P, U, Env, R, V)
end

make = function(P, U, inheritedEnv)
    local wrapper
    if nativeGetfenv and nativeSetfenv then
        wrapper = function(...)
            local Env = nativeGetfenv(1)
            return start(P, U, Env, ...)
        end
        nativeSetfenv(wrapper, inheritedEnv)
    else
        wrapper = function(...)
            return start(P, U, inheritedEnv, ...)
        end
    end
    return wrapper
end

local entryEnv = nativeGetfenv and nativeGetfenv(1) or _ENV or _G
return make(prototypes[1], {}, entryEnv)(...)
end)(__PROTOTYPES__, ...)
]=]

function Runtime.build(layout)
    layout = layout or Layout.new()
    local operands = layout.operands
    local fetch = "a, b, c, d = I[" .. tostring(operands[1]) .. "], I["
        .. tostring(operands[2]) .. "], I[" .. tostring(operands[3]) .. "], I["
        .. tostring(operands[4]) .. "]"
    local source = template:gsub("__FETCH_OPERANDS__", function()
        return fetch
    end):gsub("__DISPATCH__", function()
        return dispatch.build(layout.opcodes)
    end)
    source = source:gsub('__FIELD_(%w+)__', function(name)
        return tostring(assert(layout.fields[name], 'Missing VM prototype key'))
    end):gsub('__COUNT_KEY__', function() return tostring(layout.countKey) end)
    return source
end

return Runtime
`,"prometheus.vm.runtime_calls":`-- Call, return, and register clearing handlers. Fixed arities keep argument
-- passing in native Lua calls so the VM does not build a temporary arg pack.
local M = {}

local bodies = {
    CALL = [==[
        x, y = R[b], R[c]
        if nativeGetfenv and x == nativeGetfenv and (y[__COUNT_KEY__] == 0 or y[1] == nil or y[1] == 1) then
            if d == -1 then
                R[a] = { [__COUNT_KEY__] = 1, Env }
            elseif d == 1 then
                R[a] = Env
            end
        elseif d == -1 then
            R[a] = pack(x(nativeUnpack(y, 1, y[__COUNT_KEY__])))
        elseif d == 1 then
            R[a] = x(nativeUnpack(y, 1, y[__COUNT_KEY__]))
        else
            x(nativeUnpack(y, 1, y[__COUNT_KEY__]))
        end
    ]==],
    TAILCALL = [==[
        x, y = R[a], R[b]
        if nativeGetfenv and x == nativeGetfenv and (y[__COUNT_KEY__] == 0 or y[1] == nil or y[1] == 1) then
            return Env
        end
        return x(nativeUnpack(y, 1, y[__COUNT_KEY__]))
    ]==],
    CLEARS = [==[
        for x = 1, #a do
            R[a[x]] = nil
        end
    ]==],
    RETURN0 = [==[return]==],
    RETURN1 = [==[return R[a]]==],
    RETURN2 = [==[return R[a], R[b]]==],
    RETURN3 = [==[return R[a], R[b], R[c]]==],
}

local function callBody(arity)
    local args = {}
    for i = 1, arity do
        args[i] = "R[c[" .. tostring(i) .. "]]"
    end
    local invocation = "x(" .. table.concat(args, ", ") .. ")"
    local intercept = arity == 0
        and "nativeGetfenv and x == nativeGetfenv"
        or "nativeGetfenv and x == nativeGetfenv and (R[c[1]] == nil or R[c[1]] == 1)"
    return "x = R[b]\\n"
        .. "if " .. intercept .. " then\\n"
        .. "    if d == -1 then\\n"
        .. "        R[a] = { [__COUNT_KEY__] = 1, Env }\\n"
        .. "    elseif d == 1 then\\n"
        .. "        R[a] = Env\\n"
        .. "    end\\n"
        .. "elseif d == -1 then\\n"
        .. "    R[a] = pack(" .. invocation .. ")\\n"
        .. "elseif d == 1 then\\n"
        .. "    R[a] = " .. invocation .. "\\n"
        .. "else\\n"
        .. "    " .. invocation .. "\\n"
        .. "end"
end

local function tailCallBody(arity)
    local args = {}
    for i = 1, arity do
        args[i] = "R[b[" .. tostring(i) .. "]]"
    end
    local invocation = "x(" .. table.concat(args, ", ") .. ")"
    local intercept = arity == 0
        and "nativeGetfenv and x == nativeGetfenv"
        or "nativeGetfenv and x == nativeGetfenv and (R[b[1]] == nil or R[b[1]] == 1)"
    return "x = R[a]\\n"
        .. "if " .. intercept .. " then\\n"
        .. "    return Env\\n"
        .. "end\\n"
        .. "return " .. invocation
end

for arity = 0, 3 do
    bodies["CALL" .. tostring(arity)] = callBody(arity)
    bodies["TAILCALL" .. tostring(arity)] = tailCallBody(arity)
end

function M.merge(target)
    for name, body in pairs(bodies) do
        target[name] = body
    end
    return target
end

return M
`,"prometheus.vm.runtime_dispatch":`-- Opcode bodies are kept separate from runtime.lua so both files stay small.
local M = {}
local callBodies = require("prometheus.vm.runtime_calls")

local bodies = {
    LOAD = [==[R[a] = K[b]]==],
    NIL = [==[R[a] = nil]==],
    MOVE = [==[R[a] = R[b]]==],
    CLEAR = [==[R[a] = nil]==],
    CELL = [==[x = R[b]; R[a] = { x }]==],
    GETCELL = [==[R[a] = R[b][1]]==],
    SETCELL = [==[R[a][1] = R[b]]==],
    GETUP = [==[R[a] = U[b][1]]==],
    SETUP = [==[U[a][1] = R[b]]==],
    GLOBAL = [==[R[a] = Env[K[b]]]==],
    SETGLOBAL = [==[Env[K[a]] = R[b]]==],
    GETTABLE = [==[R[a] = R[b][R[c]]]==],
    SETTABLE = [==[R[a][R[b]] = R[c]]==],
    TABLE = [==[R[a] = {}]==],
    EXPAND = [==[
        x = R[c]
        for y = 1, x[__COUNT_KEY__] do
            R[a][b + y - 1] = x[y]
        end
    ]==],
    ARGS = [==[
        x = { [__COUNT_KEY__] = 0 }
        for _, y in nativeIpairs(b) do
            x[__COUNT_KEY__] = x[__COUNT_KEY__] + 1
            x[x[__COUNT_KEY__]] = R[y]
        end
        if c ~= 0 then
            y = R[c]
            for d = 1, y[__COUNT_KEY__] do
                x[__COUNT_KEY__] = x[__COUNT_KEY__] + 1
                x[x[__COUNT_KEY__]] = y[d]
            end
        end
        R[a] = x
    ]==],
    TAKE = [==[R[a] = R[b][c]]==],
    VARARG = [==[R[a] = V]==],
    RETURN = [==[
        x = R[a]
        return nativeUnpack(x, 1, x[__COUNT_KEY__])
    ]==],
    CLOSURE = [==[
        x = P[__FIELD_children__][b]
        y = {}
        for d = 1, #x[__FIELD_captures__] do
            local capture = x[__FIELD_captures__][d]
            if capture[1] == 0 then
                y[d] = R[capture[2]]
            else
                y[d] = U[capture[2]]
            end
        end
        R[a] = make(x, y, Env)
    ]==],
    JMP = [==[pc = a]==],
    JFALSE = [==[x = R[a]; R[a] = nil; if not x then pc = b end]==],
    JTRUE = [==[x = R[a]; R[a] = nil; if x then pc = b end]==],
    ADD = [==[R[a] = R[b] + R[c]]==],
    SUB = [==[R[a] = R[b] - R[c]]==],
    MUL = [==[R[a] = R[b] * R[c]]==],
    DIV = [==[R[a] = R[b] / R[c]]==],
    MOD = [==[R[a] = R[b] % R[c]]==],
    POW = [==[R[a] = R[b] ^ R[c]]==],
    CONCAT = [==[R[a] = R[b] .. R[c]]==],
    LT = [==[R[a] = R[b] < R[c]]==],
    LE = [==[R[a] = R[b] <= R[c]]==],
    GT = [==[R[a] = R[b] > R[c]]==],
    GE = [==[R[a] = R[b] >= R[c]]==],
    EQ = [==[R[a] = R[b] == R[c]]==],
    NE = [==[R[a] = R[b] ~= R[c]]==],
    NOT = [==[R[a] = not R[b]]==],
    NEG = [==[R[a] = -R[b]]==],
    LEN = [==[R[a] = #R[b]]==],
    FORPREP = [==[
        x = nativeTonumber(R[a])
        if x == nil then nativeError("'for' initial value must be a number", 0) end
        R[a] = x
        x = nativeTonumber(R[b])
        if x == nil then nativeError("'for' limit must be a number", 0) end
        R[b] = x
        x = nativeTonumber(R[c])
        if x == nil then nativeError("'for' step must be a number", 0) end
        R[c] = x
    ]==],
    FORCHECK = [==[
        if R[d] ~= R[d] then
            R[a] = false
        elseif R[d] > 0 then
            R[a] = R[b] <= R[c]
        else
            R[a] = R[b] >= R[c]
        end
    ]==],
}

callBodies.merge(bodies)

function M.build(opcodes)
    local entries = {}
    for name, id in pairs(opcodes) do
        local body = bodies[name]
        assert(body and type(id) == "number", "Missing VM handler for opcode " .. tostring(name))
        entries[#entries + 1] = { id = id, name = name, body = body }
    end
    table.sort(entries, function(left, right) return left.id < right.id end)
    for i = 2, #entries do
        assert(entries[i - 1].id < entries[i].id, "Duplicate VM opcode ID")
    end

    local function indent(source, prefix)
        return prefix .. source:gsub("\\n", "\\n" .. prefix)
    end

    local function emit(first, last, depth)
        local prefix = string.rep("    ", depth)
        if first == last then
            local entry = entries[first]
            return prefix .. "if opcode == " .. tostring(entry.id) .. " then\\n"
                .. indent(entry.body, prefix .. "    ") .. "\\n"
                .. prefix .. "else\\n"
                .. prefix .. "    nativeError('unknown VM opcode: ' .. tostring(opcode), 0)\\n"
                .. prefix .. "end"
        end

        local middle = math.floor((first + last) / 2)
        local split = entries[middle].id
        return prefix .. "if opcode <= " .. tostring(split) .. " then\\n"
            .. emit(first, middle, depth + 1) .. "\\n"
            .. prefix .. "else\\n"
            .. emit(middle + 1, last, depth + 1) .. "\\n"
            .. prefix .. "end"
    end

    assert(#entries > 0, "No VM opcodes registered")
    return emit(1, #entries, 0)
end

return M
`,"prometheus.vm.statements":`local Ast = require("prometheus.ast")
local K = Ast.AstKind

local function emitList(self, expressions, count)
	return self:list(expressions or {}, count)
end

local function release(self, regs)
	for _, reg in ipairs(regs or {}) do self:free(reg) end
end

local function emitWriteIndex(self, base, key, value)
	self:emit("SETTABLE", base, key, value)
end

return function(Compiler)
	function Compiler:cleanup(scope)
		if not scope or scope.isGlobal then return end
		for id = 1, #scope.variables do
			if scope.variables[id] then self:emit("CLEAR", self:localRegister(scope, id)) end
		end
	end

	function Compiler:cleanupTo(scopeDepth)
		for i = #self.scopeStack, scopeDepth + 1, -1 do
			self:cleanup(self.scopeStack[i])
		end
	end

	function Compiler:block(block, doCleanup)
		local scope = block.scope
		table.insert(self.scopeStack, scope)
		for _, statement in ipairs(block.statements) do self:statement(statement) end
		if doCleanup ~= false then self:cleanup(scope) end
		self.scopeStack[#self.scopeStack] = nil
	end

	local function loopFor(self, node)
		for i = #self.loops, 1, -1 do
			if self.loops[i].node == node then return self.loops[i] end
		end
		error("loop statement is not active")
	end

	local function loopRecord(self, node, continueDepth)
		local record = {
			node = node,
			scopeDepth = #self.scopeStack,
			continueDepth = continueDepth or #self.scopeStack,
			breaks = {},
			continues = {},
		}
		table.insert(self.loops, record)
		return record
	end

	local function finishLoop(self, record, breakTarget, continueTarget)
		for _, jump in ipairs(record.breaks) do self:patch(jump, 1, breakTarget) end
		for _, jump in ipairs(record.continues) do self:patch(jump, 1, continueTarget) end
		self.loops[#self.loops] = nil
	end

	local function compileIf(self, node)
		local done = {}
		local branches = {{condition = node.condition, body = node.body}}
		for _, branch in ipairs(node.elseifs or {}) do branches[#branches + 1] = branch end
		for _, branch in ipairs(branches) do
			local condition = self:expression(branch.condition, 1)[1]
			local skip = self:emit("JFALSE", condition, 0)
			self:free(condition)
			self:block(branch.body, true)
			done[#done + 1] = self:emit("JMP", 0)
			self:patch(skip, 2, self:position())
		end
		if node.elsebody then self:block(node.elsebody, true) end
		local endPos = self:position()
		for _, jump in ipairs(done) do self:patch(jump, 1, endPos) end
	end

	local function compileWhile(self, node)
		local record = loopRecord(self, node)
		local check = self:position()
		local condition = self:expression(node.condition, 1)[1]
		local exit = self:emit("JFALSE", condition, 0)
		self:block(node.body, true)
		local continueTarget = self:position()
		self:emit("JMP", check)
		local clearPos = self:position()
		self:patch(exit, 2, clearPos)
		finishLoop(self, record, clearPos, continueTarget)
		self:free(condition)
	end

	local function compileRepeat(self, node)
		local record = loopRecord(self, node, #self.scopeStack + 1)
		record.bodyScope = node.body.scope
		local start = self:position()
		self:block(node.body, false)
		local conditionPos = self:position()
		local condition = self:expression(node.condition, 1)[1]
		local leave = self:emit("JTRUE", condition, 0)
		self:free(condition)
		self:cleanup(node.body.scope)
		self:emit("JMP", start)
		local cleanupExit = self:position()
		self:patch(leave, 2, cleanupExit)
		self:cleanup(node.body.scope)
		local endPos = self:position()
		finishLoop(self, record, endPos, conditionPos)
	end

	local function compileNumericFor(self, node)
		local control = emitList(self, {node.initialValue, node.finalValue, node.incrementBy}, 3)
		self:emit("FORPREP", control[1], control[2], control[3])
		local record = loopRecord(self, node)
		local check = self:position()
		local ok = self:alloc()
		self:emit("FORCHECK", ok, control[1], control[2], control[3])
		local exit = self:emit("JFALSE", ok, 0)
		self:initVariable(node.scope, node.id, control[1])
		self:block(node.body, true)
		local advance = self:position()
		local nextValue = self:alloc()
		self:emit("ADD", nextValue, control[1], control[3])
		self:emit("MOVE", control[1], nextValue)
		self:emit("CLEAR", nextValue)
		self:emit("JMP", check)
		local endPos = self:position()
		self:patch(exit, 2, endPos)
		finishLoop(self, record, endPos, advance)
		self:free(ok)
		self:free(nextValue)
		release(self, control)
	end

	local function compileGenericFor(self, node)
		local values = emitList(self, node.expressions, 3)
		local iterator, state, control = values[1], values[2], values[3]
		local record = loopRecord(self, node)
		local check = self:position()
		local results = self:alloc()
		self:emit("CALL2", results, iterator, {state, control}, -1)
		local first = self:alloc()
		self:emit("TAKE", first, results, 1)
		local nilreg, ended = self:alloc(), self:alloc()
		local iterationTemps = {results, first, nilreg, ended}
		self:emit("NIL", nilreg)
		self:emit("EQ", ended, first, nilreg)
		local exit = self:emit("JTRUE", ended, 0)
		self:emit("MOVE", control, first)
		for i, id in ipairs(node.ids) do
			local value = self:alloc()
			self:emit("TAKE", value, results, i)
			self:initVariable(node.scope, id, value)
			iterationTemps[#iterationTemps + 1] = value
		end
		for _, reg in ipairs(iterationTemps) do self:emit("CLEAR", reg) end
		self:block(node.body, true)
		local continueTarget = self:position()
		self:emit("JMP", check)
		local endPos = self:position()
		self:patch(exit, 2, endPos)
		finishLoop(self, record, endPos, continueTarget)
		release(self, iterationTemps)
		release(self, values)
	end

	local function assignmentTarget(self, target)
		if target.kind == K.AssignmentVariable or target.kind == K.AssignmentGlobalVariable then return {scope = target.scope, id = target.id} end
		if target.kind == K.AssignmentIndexing then
			local base = self:expression(target.base, 1)[1]
			local key = self:expression(target.index, 1)[1]
			return {base = base, key = key}
		end
		error("invalid assignment target: " .. tostring(target.kind))
	end

	local function storeTarget(self, target, value)
		if target.scope then self:writeVariable(target.scope, target.id, value)
		else emitWriteIndex(self, target.base, target.key, value) end
	end

	local function compileAssignment(self, node)
		local targets = {}
		for i, target in ipairs(node.lhs) do targets[i] = assignmentTarget(self, target) end
		local values = emitList(self, node.rhs, #targets)
		-- Lua stores a parallel assignment from right to left after evaluating RHSs.
		for i = #targets, 1, -1 do storeTarget(self, targets[i], values[i]) end
		release(self, values)
		for _, target in ipairs(targets) do
			if target.base then self:free(target.base); self:free(target.key) end
		end
	end

	local compoundOp = {
		[K.CompoundAddStatement] = "ADD", [K.CompoundSubStatement] = "SUB",
		[K.CompoundMulStatement] = "MUL", [K.CompoundDivStatement] = "DIV",
		[K.CompoundModStatement] = "MOD", [K.CompoundPowStatement] = "POW",
		[K.CompoundConcatStatement] = "CONCAT",
	}

	local function compileCompound(self, node)
		local target = assignmentTarget(self, node.lhs)
		local old = self:alloc()
		if target.scope then
			local value = self:readVariable(target.scope, target.id)
			self:emit("MOVE", old, value)
			self:free(value)
		else
			self:emit("GETTABLE", old, target.base, target.key)
		end
		local rhs = self:expression(node.rhs, 1)[1]
		local result = self:alloc()
		self:emit(compoundOp[node.kind], result, old, rhs)
		storeTarget(self, target, result)
		release(self, {old, rhs, result})
		if target.base then self:free(target.base); self:free(target.key) end
	end

	local function compileLocal(self, node)
		local values = emitList(self, node.expressions, #node.ids)
		for i, id in ipairs(node.ids) do self:initVariable(node.scope, id, values[i]) end
		release(self, values)
	end

	local function compileFunctionDeclaration(self, node)
		local indexed = #node.indices > 0
		local base = indexed and self:readVariable(node.scope, node.id) or nil
		if indexed then
			for i = 1, #node.indices - 1 do
				local key, nextBase = self:load(node.indices[i]), self:alloc()
				self:emit("GETTABLE", nextBase, base, key)
				self:free(base); self:free(key)
				base = nextBase
			end
		end
		local fn = self:functionLiteral(node)
		if indexed then
			local key = self:load(node.indices[#node.indices])
			self:emit("SETTABLE", base, key, fn)
			self:free(key); self:free(base)
		else
			self:writeVariable(node.scope, node.id, fn)
		end
		self:free(fn)
	end

	function Compiler:statement(node)
		local kind = node.kind
		if kind == K.NopStatement then return
		elseif kind == K.DoStatement then self:block(node.body, true)
		elseif kind == K.IfStatement then compileIf(self, node)
		elseif kind == K.WhileStatement then compileWhile(self, node)
		elseif kind == K.RepeatStatement then compileRepeat(self, node)
		elseif kind == K.ForStatement then compileNumericFor(self, node)
		elseif kind == K.ForInStatement then compileGenericFor(self, node)
		elseif kind == K.LocalVariableDeclaration then compileLocal(self, node)
		elseif kind == K.AssignmentStatement then compileAssignment(self, node)
		elseif compoundOp[kind] then compileCompound(self, node)
		elseif kind == K.LocalFunctionDeclaration then
			local nilreg = self:load(nil)
			self:initVariable(node.scope, node.id, nilreg)
			self:free(nilreg)
			local fn = self:functionLiteral(node)
			self:writeVariable(node.scope, node.id, fn)
			self:free(fn)
		elseif kind == K.FunctionDeclaration then compileFunctionDeclaration(self, node)
		elseif kind == K.BreakStatement or kind == K.ContinueStatement then
			local record = loopFor(self, node.loop)
			local depth = kind == K.ContinueStatement and record.continueDepth or record.scopeDepth
			self:cleanupTo(depth)
			local jump = self:emit("JMP", 0)
			local list = kind == K.ContinueStatement and record.continues or record.breaks
			list[#list + 1] = jump
		elseif kind == K.ReturnStatement then
			if #node.args == 1 and not node.args[1].isParenthesizedExpression
				and (node.args[1].kind == K.FunctionCallExpression or node.args[1].kind == K.PassSelfFunctionCallExpression) then
				self:call(node.args[1], -1, true)
				return
			end
			if self:fixedReturn(node.args) then return end
			local values = emitList(self, node.args, nil)
			self:emit("RETURN", values[1])
			release(self, values)
		elseif kind == K.FunctionCallStatement or kind == K.PassSelfFunctionCallStatement then
			local call = {kind = kind == K.FunctionCallStatement and K.FunctionCallExpression or K.PassSelfFunctionCallExpression,
				base = node.base, args = node.args, passSelfFunctionName = node.passSelfFunctionName}
			self:call(call, 0, false)
		else error("unsupported statement: " .. tostring(kind)) end
	end
end
`,"prometheus.vm.strings":`-- Cache interpreter literals at startup so protected decoders stay off its hot path.
local Ast = require('prometheus.ast')
local visitast = require('prometheus.visitast')
local Kind = Ast.AstKind

return function(ast)
    local runtime = ast.vmRuntime
    if not runtime then return end
    local data, cache
    local entries, ids, variables, values = {}, {}, {}, {}
    local wrapper = Ast.TopNode(Ast.Block({Ast.ReturnStatement({runtime})}))
    visitast(wrapper, nil, function(node, context)
        if node.kind == Kind.StringExpression then
            if not data then
                data, cache = Ast.LocalSymbol('_vm_string_data'), Ast.LocalSymbol('_vm_string_cache')
            end
            local id = ids[node.value]
            if not id then
                id = #entries + 1
                ids[node.value] = id
                entries[id] = Ast.TableEntry(Ast.StringExpression(node.value))
                variables[id] = Ast.LocalSymbol('_vm_string_value_' .. id)
                values[id] = Ast.IndexExpression(Ast.VariableExpression(cache),
                    Ast.NumberExpression(id))
            end
            return Ast.VariableExpression(variables[id])
        end
    end)
    if not data then return end
    table.insert(runtime.body.statements, 1,
        Ast.LocalVariableDeclaration({cache}, {Ast.VariableExpression(data)}))
    table.insert(runtime.body.statements, 2,
        Ast.LocalVariableDeclaration(variables, values))
    table.insert(ast.body.statements, 1,
        Ast.LocalVariableDeclaration({data}, {Ast.TableConstructorExpression(entries)}))
end
`,prometheus:`-- This Script is Part of the Prometheus Obfuscator by levno-710
--
-- prometheus.lua
--
-- This file is the entrypoint for Prometheus

-- Configure package.path for require
local function script_path()
	local str = debug.getinfo(2, "S").source:sub(2)
	return str:match("(.*[/%\\\\])")
end

local oldPkgPath = package.path;
package.path = script_path() .. "?.lua;" .. package.path;

-- Math.random Fix for Lua5.1
-- Check if fix is needed
if not pcall(function()
    return math.random(1, 2^40);
end) then
    local oldMathRandom = math.random;
    math.random = function(a, b)
        if not a then
            return oldMathRandom();
        end
        if not b then
            return math.random(1, a);
        end
        if a > b then
            a, b = b, a;
        end
        local diff = b - a;
        assert(diff >= 0);
        if diff > 2 ^ 31 - 1 then
            return math.floor(oldMathRandom() * diff + a);
        else
            return oldMathRandom(a, b);
        end
    end
end

-- newproxy polyfill
_G.newproxy = _G.newproxy or function(arg)
    if arg then
        return setmetatable({}, {});
    end
    return {};
end


-- Require Prometheus Submodules
local Pipeline = require("prometheus.pipeline");
local highlight = require("highlightlua");
local colors = require("colors");
local Logger = require("logger");
local Presets = require("presets");
local Config = require("config");
local util = require("prometheus.util");
local SourceMap = require("prometheus.sourcemap");
local Traceback = require("prometheus.traceback");

-- Restore package.path
package.path = oldPkgPath;

-- Export
return {
    Pipeline = Pipeline;
    SourceMap = SourceMap;
    Traceback = Traceback;
    colors = colors;
    Config = util.readonly(Config); -- Readonly
    Logger = Logger;
    highlight = highlight;
    Presets = Presets;
}

`};function d(e){let t=``;for(;e.includes(`]${t}]`);)t+=`=`;return`[${t}[${e}]${t}]`}const f=`--//  Krypthmor Obfuscation Services
`;let p=null;function m(e){if(typeof process<`u`&&process.versions?.node){let t=e.startsWith(`/@fs/`)?e.slice(4):e;if(t.startsWith(`file://`))try{return new URL(t).pathname.replace(/^\/([A-Za-z]:)/,`$1`)}catch{}return t=t.replace(/^\/([A-Za-z]:)/,`$1`)}return e}async function h(){return p||=import(`./dist-B5Py_zLU.js`).then(e=>/* @__PURE__ */ c(e.default,1)).then(e=>{let t=globalThis.wasmoon?.LuaFactory,n=e.LuaFactory,r=e.default?.LuaFactory,i=t??n??r;if(typeof i!=`function`)throw Error(`Unable to resolve LuaFactory export from wasmoon.`);return i})}const g=Object.entries(u).map(([e,t])=>{let n=`@/src/${e.split(`.`).join(`/`)}.lua`;return`
package.preload[ ${d(e)} ] = function(...)
  local chunk, err = load(${d(t)}, ${d(n)}, "t")
  if not chunk then
    error(err)
  end
  return chunk(...)
end`}).join(`
`);function _(e){return`
_G.arg = _G.arg or {}
${g}

local logs = {}
local unpackFn = table.unpack or unpack
local function pushLog(level, ...)
  local parts = {}
  for i = 1, select("#", ...) do
    parts[#parts + 1] = tostring(select(i, ...))
  end
  if type(_G.__prometheusPushLog) == "function" then
    _G.__prometheusPushLog(level, unpackFn(parts))
  end
  logs[#logs + 1] = { level = level, message = table.concat(parts, " ") }
end

if not math.log10 then
  math.log10 = function(value)
    return math.log(value, 10)
  end
end

local Prometheus = require("prometheus")
Prometheus.Logger.logLevel = Prometheus.Logger.LogLevel.Info
Prometheus.colors.enabled = false
Prometheus.Logger.debugCallback = function(...) pushLog("debug", ...) end
Prometheus.Logger.logCallback = function(...) pushLog("info", ...) end
Prometheus.Logger.warnCallback = function(...) pushLog("warn", ...) end
Prometheus.Logger.errorCallback = function(...)
  pushLog("error", ...)
  error(table.concat((function(...)
    local parts = {}
    for i = 1, select("#", ...) do
      parts[#parts + 1] = tostring(select(i, ...))
    end
    return parts
  end)(...), " "))
end

local ok, outputOrError = xpcall(function()
  local preset = ${d(e.preset)}
  local source = ${d(e.source)}
  local filename = ${d(e.filename)}
${e.useLuaEPipeline?`
  -- Krypthmor 1.0 guard: obfuscated in its own lighter pass (no Vmify/Cff) and
  -- prepended as a standalone chunk so it runs before the payload loads.
  local guardSource = ${d(`local type_ = type
local __KRYPTH_WARN = warn or function(...) end
local __KRYPTH_GUARD_OK = pcall(function()
if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
local warn = warn or function(...) end
local __KRYPTH_EDG_RUNTIME_KEY = 0
do
	local function __KRYPTH_TAMPER_EXEC()
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local failures = 0
	local EdG = 1149093411
	local EdG_expected = 1149093411
	local EdG_index = 0
	local function __KRYPTH_EDG_STEP(state, outcome, label, index)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local label_hash = 0
	label = tostring(label or "")
	for byte_index = 1, #label do
		label_hash = (label_hash * 33 + string.byte(label, byte_index)) % 2147483647
	end
	return (state * 48271 + outcome * 69621 + index * 97 + label_hash) % 2147483647
end
	local function check(name, callback)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local ok = pcall(callback)
	EdG_index = EdG_index + (1)
	local label = tostring(name or "")
	EdG = __KRYPTH_EDG_STEP(EdG, ok and 1 or 0, label, EdG_index)
	EdG_expected = __KRYPTH_EDG_STEP(EdG_expected, 1, label, EdG_index)
	if not ok then
		failures = failures + (1)
	end
	return ok
end
	check("client dev console visibility api", (function()
	local starterGui = game:GetService("StarterGui")
	local success, isOpen = pcall((function()
	return starterGui:GetCore("DevConsoleVisible")
end))
	if not success or typeof(isOpen) ~= "boolean" then
		error("", 0)
	end
end))
	local function verify_header_xor(tdvc_table, header_sig)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	if type_(tdvc_table) ~= "table" or type_(tdvc_table[1]) ~= "number" or type_(tdvc_table[2]) ~= "number" or bit32.bxor(tdvc_table[1], tdvc_table[2]) ~= header_sig then
		error("", 0)
	end
	return true
end
	local function verify_watermark(const_pool)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local watermark = type_(const_pool) == "table" and const_pool[2] or nil
	if type_(watermark) ~= "string" or #watermark ~= 64 then
		error("", 0)
	end
	return true
end
	check("integrity/header xor", (function()
	verify_header_xor({ 181, 71 }, 242)
end))
	check("integrity/watermark length", (function()
	verify_watermark({ [2] = ("-- Protected by Krypthmor 1.0 --                            " .. "    ") })
end))
	local seeds = { { 178, 88, 248, 47, 250, 117, 98, 2, 221, 251, 157, 37, 202, 135, 40, 40, 96, 177, 5, 192, 254, 204 }, { 113, 117, 87, 127, 69, 35, 65, 59, 27, 191, 91, 185, 134, 91, 76, 149, 90, 211 }, { 220, 98, 91, 122, 154, 177, 17, 181, 120, 78, 177, 243, 204, 65 } }
	for seed_index, seed in ipairs(seeds) do
		check("integrity/key seed " .. seed_index .. " shape and byte range", (function()
	if type_(seed) ~= "table" or #seed < 12 or #seed > 24 then
		error("", 0)
	end
	for byte_index = 1, #seed do
		local byte = seed[byte_index]
		if type_(byte) ~= "number" or byte % 1 ~= 0 or byte < 1 or byte > 255 then
			error("", 0)
		end
	end
end))
	end
	check("integrity/key hash", (function()
	local seed_hash, seed_count = 0, 0
	for seed_index, seed in ipairs(seeds) do
		for byte_index = 1, #seed do
			local byte = seed[byte_index]
			seed_count = seed_count + (1)
			seed_hash = (seed_hash * 257 + byte + seed_count) % 2147483647
		end
		if seed_index == 1 or seed_index == 2 then
			seed_count = seed_count + (1)
			local separator = (seed_index == 1 and 257 or 263)
			seed_hash = (seed_hash * 257 + separator + seed_count) % 2147483647
		end
	end
	if seed_hash ~= 1928494952 then
		error("", 0)
	end
end))
	check("integrity/xor self-test", (function()
	if bit32.bxor(165, 60) ~= 153 or bit32.bxor(153, 60) ~= 165 then
		error("", 0)
	end
end))
	local function fail(message)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	error(tostring(message), 0)
end
	local function expect(condition, message)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	if not condition then
		fail(message)
	end
end
	local function exact(label, actual, expected)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	if actual ~= expected then
		fail(string.format("%s: expected %.17g, got %.17g", label, expected, actual))
	end
end
	local function exactUDim2(label, actual, xScale, xOffset, yScale, yOffset)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	exact(label .. ".X.Scale", actual.X.Scale, xScale)
	exact(label .. ".X.Offset", actual.X.Offset, xOffset)
	exact(label .. ".Y.Scale", actual.Y.Scale, yScale)
	exact(label .. ".Y.Offset", actual.Y.Offset, yOffset)
end
	local function exactVector2(label, actual, x, y)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	exact(label .. ".X", actual.X, x)
	exact(label .. ".Y", actual.Y, y)
end
	local function near(label, actual, expected, tolerance)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	if actual ~= actual or math.abs(actual - expected) > tolerance then
		fail(string.format("%s: expected %.17g +/- %.3g, got %.17g", label, expected, tolerance, actual))
	end
end
	local function nearUDim2(label, actual, xScale, xOffset, yScale, yOffset, tolerance)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	near(label .. ".X.Scale", actual.X.Scale, xScale, tolerance)
	near(label .. ".X.Offset", actual.X.Offset, xOffset, tolerance)
	near(label .. ".Y.Scale", actual.Y.Scale, yScale, tolerance)
	near(label .. ".Y.Offset", actual.Y.Offset, yOffset, tolerance)
end
	local function nearVector2(label, actual, x, y, tolerance)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	near(label .. ".X", actual.X, x, tolerance)
	near(label .. ".Y", actual.Y, y, tolerance)
end
	local function checkCMetadata(label, callback, expectedName)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local source, line, name, argumentCount, isVariadic, identity = debug.info(callback, "slnaf")
	expect(source == "[C]", label .. " source was " .. tostring(source))
	expect(line == -1, label .. " line was " .. tostring(line))
	expect(name == expectedName, label .. " name was " .. tostring(name))
	expect(argumentCount == 0, label .. " argument count was " .. tostring(argumentCount))
	expect(isVariadic == true, label .. " was not variadic")
	expect(rawequal(identity, callback), label .. " function identity changed")
end
	local function checkNativeIntegrity(label, callback, expectedName)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	checkCMetadata(label, callback, expectedName)
	local baseEnvironment = getfenv(0)
	local before = getfenv(callback)
	expect(rawequal(before, baseEnvironment), label .. " environment identity split")
	expect(not pcall(setfenv, callback, {}), label .. " accepted setfenv")
	expect(rawequal(getfenv(callback), before), label .. " environment changed after failed setfenv")
	local environment = (function() if type_(getgenv) == "function" then return getgenv() else return baseEnvironment end end)()
	local isCClosure = rawget(environment, "iscclosure")
	local isLClosure = rawget(environment, "islclosure")
	if type_(isCClosure) == "function" then
		expect(isCClosure(callback), label .. " iscclosure mismatch")
	end
	if type_(isLClosure) == "function" then
		expect(not isLClosure(callback), label .. " islclosure mismatch")
	end
end
	local function expectError(label, callback)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local ok = pcall(callback)
	expect(not ok, label .. " did not raise")
end
	local canonicalXpcall = xpcall
	local expectXError
	expectXError = (function(label, nativeTarget, callback)
	local handlerCalls = 0
	local frames
	local ok, message = canonicalXpcall(callback, (function(value)
	handlerCalls = handlerCalls + (1)
	frames = { debug.info(2, "f"), debug.info(3, "f"), debug.info(4, "f"), debug.info(5, "f") }
	return tostring(value)
end))
	expect(not ok, label .. " did not raise")
	expect(handlerCalls == 1, label .. " error handler count mismatch")
	expect(type_(message) == "string" and #message > 0, label .. " did not return an error string")
	expect(type_(frames) == "table", label .. " did not capture error frames")
	expect(rawequal(frames[1], nativeTarget), label .. " native error frame changed")
	expect(rawequal(frames[2], callback), label .. " callback frame changed")
	expect(rawequal(frames[3], canonicalXpcall), label .. " xpcall frame changed")
	expect(rawequal(frames[4], expectXError), label .. " helper frame changed")
end)
	local function safe_loadstring(chunk, chunkname)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	if type_(chunk) ~= "string" then
		return nil, "invalid chunk type"
	end
	local environment = (type_(getfenv) == "function" and getfenv(0)) or _G
	local real_load = (environment and rawget(environment, "loadstring")) or (environment and rawget(environment, "load")) or loadstring or load
	if type_(real_load) ~= "function" then
		return nil, "compiler unavailable"
	end
	local ok, fn, load_error = pcall(real_load, chunk, chunkname)
	if ok and type_(fn) == "function" then
		return fn
	end
	return nil, load_error or fn or "compile failed"
end
	local function format_krypth_error(err_msg, pc, line_map)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	local body = tostring(err_msg)
	local _, parsed_body = string.match(body, ":(%d+):%s*(.*)")
	if parsed_body then
		body = parsed_body
	end
	local mapped_line = (type_(line_map) == "table" and line_map[pc]) or "?"
	return "KRYPTH:" .. tostring(mapped_line) .. ": " .. body
end
	local function __KRYPTHUTILITYAG32()
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	check("L2 standard Lua types and math", (function()
	expect(type_("") == "string" and type_(0) == "number" and type_(nil) == "nil", "type scalar semantics mismatch")
	expect(type_(true) == "boolean" and type_({}) == "table" and type_(print) == "function", "type container semantics mismatch")
	expect(math.floor(-1.25) == -2 and math.floor(1.9) == 1, "math.floor mismatch")
	expect(math.ceil(1.2) == 2 and math.abs(-5) == 5, "math.ceil/math.abs mismatch")
end))
	check("L2 pcall return and error semantics", (function()
	local ok, first, middle, last = pcall((function()
	return 1, nil, 3
end))
	expect(ok and first == 1 and middle == nil and last == 3, "pcall multiple return semantics mismatch")
	local error_ok, error_value = pcall((function()
	error(17, 0)
end))
	expect(not error_ok and error_value == 17, "pcall error object semantics mismatch")
end))
	check("L2 table insert remove and sort", (function()
	local values = { 10, 20, 30 }
	expect(#values == 3, "table length mismatch")
	table.insert(values, 2, 99)
	expect(values[2] == 99 and #values == 4, "table.insert mismatch")
	expect(table.remove(values, 2) == 99 and #values == 3, "table.remove mismatch")
	local sorted = { 3, 1, 2 }
	table.sort(sorted)
	expect(sorted[1] == 1 and sorted[2] == 2 and sorted[3] == 3, "table.sort mismatch")
end))
	check("L2 string library primitives", (function()
	expect(string.char(65, 66, 67) == "ABC", "string.char mismatch")
	expect(string.byte("ABC", 2) == 66, "string.byte mismatch")
	expect(string.sub("abcdef", 2, 4) == "bcd", "string.sub mismatch")
	expect(string.rep("xy", 3) == "xyxyxy", "string.rep mismatch")
end))
	check("L2 numeric edge semantics", (function()
	expect(math.min(9, 3, 7) == 3 and math.max(9, 3, 7) == 9, "math.min/max mismatch")
	local nan = 0 / 0
	expect(nan ~= nan and math.huge > 1e+308, "NaN/infinity mismatch")
	expect(7 % 3 == 1 and 2 ^ 10 == 1024, "modulo/power mismatch")
end))
	check("L2 coroutine yield and resume", (function()
	local thread = coroutine.create((function(a, b)
	local resumed = coroutine.yield(a + b)
	return resumed * 2
end))
	local first_ok, first_value = coroutine.resume(thread, 2, 3)
	expect(first_ok and first_value == 5, "coroutine first resume mismatch")
	local second_ok, second_value = coroutine.resume(thread, 4)
	expect(second_ok and second_value == 8, "coroutine second resume mismatch")
end))
	check("L2 DataModel and workspace identity", (function()
	local data_model = game
	expect((type_(data_model) == "userdata") or (typeof(data_model) == "Instance"), "game type mismatch")
	expect(data_model.ClassName == "DataModel", "game class mismatch")
	expect(typeof(workspace) == "Instance" and workspace.Parent == data_model, "workspace parent/type mismatch")
	expect(typeof(data_model:GetService("RunService")) == "Instance", "RunService lookup mismatch")
end))
	check("L2 Luau version and task API", (function()
	expect(_VERSION == "Luau", "runtime is not Luau")
	expect(type_(task) == "table", "task library missing")
	expect(type_(task.spawn) == "function" and type_(task.defer) == "function", "task spawn/defer missing")
	expect(type_(task.delay) == "function" and type_(task.wait) == "function", "task delay/wait missing")
	expect(type_(task.cancel) == "function", "task.cancel missing")
end))
	check("L2 Instance event and connection lifecycle", (function()
	local part = Instance.new("Part")
	local connection
	local ok, result = pcall((function()
	connection = part:GetPropertyChangedSignal("Position"):Connect((function()

end))
	expect(typeof(connection) == "RBXScriptConnection" and connection.Connected == true, "connection creation mismatch")
	connection:Disconnect()
	expect(connection.Connected == false, "connection disconnect mismatch")
	expect(part:IsA("BasePart") and part:IsA("PVInstance"), "Part class ancestry mismatch")
	return true
end))
	if connection then
		pcall((function()
	connection:Disconnect()
end))
	end
	part:Destroy()
	expect(ok and result == true, "Instance event lifecycle failed")
end))
	check("L2 CurrentCamera ray semantics", (function()
	local camera = workspace.CurrentCamera
	if camera then
		local ray = camera:ScreenPointToRay(100, 100)
		expect(typeof(ray.Origin) == "Vector3" and typeof(ray.Direction) == "Vector3", "camera ray datatype mismatch")
	end
end))
	check("L2 CFrame point transform round trip", (function()
	local frame = CFrame.new(5, 2, 1)
	local point = Vector3.new(1, 0, 0)
	local restored = frame:PointToObjectSpace(frame:PointToWorldSpace(point))
	expect((restored - point).Magnitude < 1e-06, "CFrame point round trip mismatch")
end))
	check("L2 Enum Font SourceSans", (function()
	expect(Enum.Font.SourceSans.Name == "SourceSans", "Enum.Font.SourceSans mismatch")
end))
	check("L2 TweenService creation", (function()
	local part = Instance.new("Part")
	local tween
	local ok, result = pcall((function()
	tween = game:GetService("TweenService"):Create(part, TweenInfo.new(0.1), { Transparency = 1 })
	expect(typeof(tween) == "Instance" and tween:IsA("Tween"), "TweenService result mismatch")
	return true
end))
	if tween then
		pcall((function()
	tween:Destroy()
end))
	end
	part:Destroy()
	expect(ok and result == true, "TweenService creation failed")
end))
	check("L2 SoundService AmbientReverb", (function()
	expect(typeof(game:GetService("SoundService").AmbientReverb) == "EnumItem", "AmbientReverb datatype mismatch")
end))
	check("L2 Lighting clock API", (function()
	expect(type_(game:GetService("Lighting"):GetMinutesAfterMidnight()) == "number", "Lighting clock result mismatch")
end))
	check("L2 BindableEvent signal", (function()
	local event = Instance.new("BindableEvent")
	local connection
	local ok, result = pcall((function()
	expect(typeof(event) == "Instance" and typeof(event.Event) == "RBXScriptSignal", "BindableEvent signal type mismatch")
	connection = event.Event:Connect((function()

end))
	expect(typeof(connection) == "RBXScriptConnection", "BindableEvent connection type mismatch")
	return true
end))
	if connection then
		pcall((function()
	connection:Disconnect()
end))
	end
	event:Destroy()
	expect(ok and result == true, "BindableEvent signal check failed")
end))
	check("L2 UserInputService properties", (function()
	local input = game:GetService("UserInputService")
	expect(type_(input.TouchEnabled) == "boolean" and type_(input.KeyboardEnabled) == "boolean", "input capability properties mismatch")
	expect(typeof(input:GetLastInputType()) == "EnumItem", "last input type mismatch")
end))
	check("L2 GuiService and StarterGui APIs", (function()
	local gui_service = game:GetService("GuiService")
	local top_left, bottom_right = gui_service:GetGuiInset()
	expect(typeof(top_left) == "Vector2" and typeof(bottom_right) == "Vector2", "GUI inset datatype mismatch")
	local starter_gui = game:GetService("StarterGui")
	expect(type_(starter_gui:GetCoreGuiEnabled(Enum.CoreGuiType.All)) == "boolean", "CoreGui enabled result mismatch")
end))
	check("L2 Instance hierarchy semantics", (function()
	local root = Instance.new("Folder")
	local parent = Instance.new("Folder")
	local child = Instance.new("Folder")
	parent.Name = "Parent"
	child.Name = "Child"
	child.Parent = parent
	parent.Parent = root
	local ok, result = pcall((function()
	expect(root:FindFirstChild("Parent") == parent, "direct child lookup mismatch")
	expect(root:FindFirstChild("Child") == nil, "FindFirstChild returned a grandchild")
	expect(parent:FindFirstChild("Child") == child, "nested child lookup mismatch")
	return true
end))
	root:Destroy()
	expect(ok and result == true, "Instance hierarchy check failed")
end))
	check("L2 HttpService GUID uniqueness", (function()
	local http = game:GetService("HttpService")
	local first = http:GenerateGUID(false)
	local second = http:GenerateGUID(false)
	expect(type_(first) == "string" and #first == 36 and first ~= second, "GUID generation mismatch")
end))
	check("L2 animation and mesh provider services", (function()
	local animation_ok, animation_provider = pcall((function()
	return game:GetService("AnimationClipProvider")
end))
	local mesh_ok, mesh_provider = pcall((function()
	return game:GetService("MeshContentProvider")
end))
	if animation_ok and mesh_ok then
		expect(animation_provider ~= mesh_provider, "provider services unexpectedly alias")
		expect(animation_provider:IsA("AnimationClipProvider"), "AnimationClipProvider class mismatch")
	end
end))
	check("L2 MemStorageService round trip when available", (function()
	local service_ok, storage = pcall((function()
	return game:GetService("MemStorageService")
end))
	if not service_ok or type_(storage.SetItem) ~= "function" or type_(storage.GetItem) ~= "function" then
		return
	end
	local key = "KRYPTHUTILITYAG32_PROBE"
	local write_ok = pcall((function()
	storage:SetItem(key, "verified")
end))
	if not write_ok then
		return
	end
	expect(storage:GetItem(key) == "verified", "MemStorageService round trip mismatch")
end))
	check("L2 DebugId uniqueness when permitted", (function()
	local ok, game_id, workspace_id = pcall((function()
	return game:GetDebugId(0), workspace:GetDebugId(0)
end))
	if ok then
		expect(type_(game_id) == "string" and #game_id > 0 and game_id ~= workspace_id, "DebugId result mismatch")
	end
end))
	check("L2 tostring metamethod semantics", (function()
	local value = setmetatable({}, { __tostring = (function()
	return "ok"
end) })
	expect(tostring(value) == "ok", "tostring metamethod mismatch")
end))
	check("L2 Instance attribute round trip", (function()
	local folder = Instance.new("Folder")
	local ok, value = pcall((function()
	folder:SetAttribute("x", 123)
	return folder:GetAttribute("x")
end))
	folder:Destroy()
	expect(ok and value == 123, "attribute round trip mismatch")
end))
	check("L2 RaycastParams defaults", (function()
	local params = RaycastParams.new()
	params.CollisionGroup = "Default"
	expect(params.IgnoreWater == false and params.CollisionGroup == "Default", "RaycastParams defaults mismatch")
end))
	check("L2 Enum EasingStyle Bounce", (function()
	expect(Enum.EasingStyle.Bounce.Name == "Bounce", "EasingStyle.Bounce mismatch")
end))
	check("L2 loadstring compilation and execution", (function()
	local fn = safe_loadstring("return 1 + 1", "")
	if type_(fn) ~= "function" then
		error("", 0)
	end
	local run_ok, value = pcall(fn)
	expect(run_ok and value == 2, "compiled Luau probe did not return 2")
end))
end
	__KRYPTHUTILITYAG32()
	check("core globals", (function()
	expect(type_(game) == "userdata", "game is not userdata")
	expect(type_(workspace) == "userdata", "workspace is not userdata")
	expect(rawequal(game:GetService("Workspace"), workspace), "Workspace identity split")
	expect(type_(Instance) == "table" and type_(Instance.new) == "function", "Instance.new missing")
	expect(type_(task) == "table", "task missing")
	expect(type_(buffer) == "table", "buffer missing")
	expect(type_(debug) == "table" and type_(debug.info) == "function", "debug.info missing")
end))
	check("runtime loader availability", (function()
	local environment = getfenv(0)
	local loader = environment and rawget(environment, "loadstring")
	if type_(loader) ~= "function" then
		loader = loadstring or load
	end
	expect(type_(loader) == "function", "loadstring/load runtime primitive missing")
end))
	check("numeric and binary semantics", (function()
	local notANumber = 0 / 0
	expect(notANumber ~= notANumber, "NaN comparison mismatch")
	expect(1 / 0 == math.huge and -1 / 0 == -math.huge, "infinity semantics mismatch")
	expect(tonumber("ff", 16) == 255, "base conversion mismatch")
	expect(math.clamp(17, -4, 9) == 9, "math.clamp mismatch")
	expect(math.round(2.5) == 3 and math.round(-2.5) == -3, "math.round mismatch")
	expect(math.sign(-17) == -1 and math.sign(0) == 0 and math.sign(17) == 1, "math.sign mismatch")
	expect(bit32.extract(240, 4, 4) == 15, "bit32.extract mismatch")
	expect(bit32.replace(0, 15, 4, 4) == 240, "bit32.replace mismatch")
	local packed = string.pack("<i2I2", -1234, 48879)
	local signed, unsigned, nextOffset = string.unpack("<i2I2", packed)
	expect(signed == -1234 and unsigned == 48879 and nextOffset == 5, "string pack/unpack mismatch")
end))
	check("binary string semantics", (function()
	local binary = string.char(65, 0, 66, 255)
	expect(#binary == 4, "binary string length mismatch")
	expect(string.byte(binary, 1) == 65 and string.byte(binary, 2) == 0, "binary string prefix mismatch")
	expect(string.byte(binary, 4) == 255, "binary string high byte mismatch")
	expect(string.sub(binary, 2, 3) == string.char(0, 66), "binary string slice mismatch")
	local calls = 0
	local transformed, replacements = string.gsub("a1b2c3", "%d", (function(digit)
	calls = calls + (1)
	return tostring(10 - tonumber(digit))
end))
	expect(transformed == "a9b8c7", "string.gsub callback result mismatch")
	expect(replacements == 3 and calls == 3, "string.gsub callback count mismatch")
end))
	check("UTF-8 semantics", (function()
	expect(type_(utf8) == "table", "utf8 library missing")
	local value = utf8.char(65, 233, 128578)
	expect(utf8.len(value) == 3, "utf8.len mismatch")
	expect(utf8.codepoint(value, 1) == 65, "first UTF-8 codepoint mismatch")
	expect(utf8.codepoint(value, 2) == 233, "second UTF-8 codepoint mismatch")
	expect(utf8.offset(value, 3) == 4, "UTF-8 offset mismatch")
	local length, invalidByte = utf8.len(string.char(255))
	expect(length == nil and invalidByte == 1, "invalid UTF-8 boundary mismatch")
	local composed = utf8.char(233)
	local decomposed = "e" .. utf8.char(769)
	expect(type_(utf8.nfcnormalize) == "function", "utf8.nfcnormalize missing")
	expect(type_(utf8.nfdnormalize) == "function", "utf8.nfdnormalize missing")
	expect(utf8.nfcnormalize(decomposed) == composed, "NFC normalization mismatch")
	expect(utf8.nfdnormalize(composed) == decomposed, "NFD normalization mismatch")
	expect(utf8.nfcnormalize("\\225\\132\\135\\225\\133\\169\\225\\134\\184\\225\\132\\140\\225\\133\\161\\225\\134\\187i\\204\\132A\\204\\134\\204\\137\\225\\132\\144\\225\\133\\163\\225\\135\\130\\225\\132\\141\\225\\133\\169\\225\\134\\183\\225\\132\\130\\225\\133\\167\\225\\134\\186") == "\\235\\180\\133\\236\\158\\164\\196\\171\\225\\186\\178\\237\\132\\147\\236\\171\\140\\235\\133\\147", "extended NFC normalization mismatch")
	expect(utf8.nfdnormalize("\\235\\177\\158\\235\\189\\136\\235\\162\\132\\237\\156\\160\\236\\169\\139") == "\\225\\132\\135\\225\\133\\163\\225\\134\\185\\225\\132\\136\\225\\133\\169\\225\\134\\175\\225\\132\\133\\225\\133\\170\\225\\134\\179\\225\\132\\146\\225\\133\\177\\225\\134\\175\\225\\132\\141\\225\\133\\164\\225\\135\\130", "extended NFD normalization mismatch")
end))
	check("table transformation semantics", (function()
	local fallback = { inherited = 91 }
	local metatable = { __index = fallback }
	local marker = {}
	local source = setmetatable({ 3, 1, 2, marker = marker }, metatable)
	local clone = table.clone(source)
	expect(clone ~= source, "table.clone reused table identity")
	expect(clone.marker == marker, "table.clone was not shallow")
	expect(getmetatable(clone) == metatable and clone.inherited == 91, "table.clone lost metatable")
	table.sort(clone)
	expect(clone[1] == 1 and clone[2] == 2 and clone[3] == 3, "table.sort mismatch")
	local moved = { 1, 2, 3, 4 }
	table.move(moved, 1, 3, 2, moved)
	expect(moved[1] == 1 and moved[2] == 1 and moved[3] == 2 and moved[4] == 3, "overlapping table.move mismatch")
	table.clear(clone)
	expect(next(clone) == nil and getmetatable(clone) == metatable, "table.clear changed table identity")
end))
	check("raw table boundaries", (function()
	local reads = 0
	local writes = 0
	local backing = { inherited = 31 }
	local proxy = setmetatable({}, { __index = (function(_, key)
	reads = reads + (1)
	return backing[key]
end), __newindex = (function(_, key, value)
	writes = writes + (1)
	backing[key] = value
end) })
	expect(rawget(proxy, "inherited") == nil and reads == 0, "rawget invoked __index")
	expect(proxy.inherited == 31 and reads == 1, "normal read skipped __index")
	rawset(proxy, "direct", 17)
	expect(rawget(proxy, "direct") == 17 and writes == 0, "rawset invoked __newindex")
	proxy.forwarded = 23
	expect(backing.forwarded == 23 and writes == 1, "normal write skipped __newindex")
end))
	check("metamethod and evaluation semantics", (function()
	local order = {}
	local storage = {}
	local proxy = setmetatable({}, { __index = (function(_, key)
	table.insert(order, "read:" .. tostring(key))
	return storage[key]
end), __newindex = (function(_, key, value)
	table.insert(order, "write:" .. tostring(key))
	storage[key] = value
end), __len = (function()
	table.insert(order, "length")
	return 19
end), __call = (function(_, left, right)
	table.insert(order, "call")
	return left, nil, right
end) })
	proxy.marker = 23
	expect(proxy.marker == 23, "metatable read/write mismatch")
	expect(#proxy == 19, "__len result mismatch")
	local first, middle, last = proxy("left", "right")
	expect(first == "left" and middle == nil and last == "right", "__call return pack mismatch")
	expect(table.concat(order, ",") == "write:marker,read:marker,length,call", "metamethod evaluation order mismatch")
	local equalCalls = 0
	local equalityMetatable = { __eq = (function(left, right)
	equalCalls = equalCalls + (1)
	return rawget(left, "value") == rawget(right, "value")
end) }
	expect(setmetatable({ value = 7 }, equalityMetatable) == setmetatable({ value = 7 }, equalityMetatable), "__eq result mismatch")
	expect(equalCalls == 1, "__eq call count mismatch")
end))
	check("coroutine and vararg semantics", (function()
	local thread = coroutine.create((function(initial)
	local resumed = coroutine.yield("yielded", nil, initial + 1)
	return "finished", resumed
end))
	expect(coroutine.status(thread) == "suspended", "new coroutine status mismatch")
	local ok, first, middle, last = coroutine.resume(thread, 40)
	expect(ok and first == "yielded" and middle == nil and last == 41, "coroutine yield pack mismatch")
	expect(coroutine.status(thread) == "suspended", "yielded coroutine status mismatch")
	local finished, label, value = coroutine.resume(thread, 99)
	expect(finished and label == "finished" and value == 99, "coroutine resume result mismatch")
	expect(coroutine.status(thread) == "dead", "finished coroutine status mismatch")
	expect(not coroutine.resume(thread), "dead coroutine resumed")
	local function count(...)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	return select("#", ...), table.pack(...)
end
	local amount, values = count(1, nil, 3, nil)
	expect(amount == 4 and values.n == 4 and values[1] == 1 and values[3] == 3, "vararg nil preservation mismatch")
	local wrapped = coroutine.wrap((function(left, right)
	local resumedValue = coroutine.yield(left + right, nil)
	return resumedValue * 2
end))
	local wrappedValue, wrappedNil = wrapped(7, 8)
	expect(wrappedValue == 15 and wrappedNil == nil, "coroutine.wrap yield pack mismatch")
	expect(wrapped(21) == 42, "coroutine.wrap completion mismatch")
	local closing = coroutine.create((function()
	coroutine.yield("paused")
end))
	local closeSetup, paused = coroutine.resume(closing)
	expect(closeSetup and paused == "paused", "coroutine.close setup mismatch")
	expect(coroutine.status(closing) == "suspended", "coroutine.close setup status mismatch")
	local closeResults = table.pack(coroutine.close(closing))
	expect(closeResults[1] == true, "coroutine.close rejected a suspended thread")
	expect(coroutine.status(closing) == "dead", "closed coroutine did not become dead")
	expect(not coroutine.resume(closing), "closed coroutine resumed")
end))
	check("library error boundaries", (function()
	expectError("negative table.create", (function()
	table.create(-1)
end))
	expectError("buffer read past end", (function()
	buffer.readu8(buffer.create(0), 0)
end))
	expectError("buffer write past end", (function()
	buffer.writeu32(buffer.create(3), 0, 1)
end))
	expectError("string.sub invalid receiver", (function()
	string.sub({}, 1)
end))
	expectError("rawget invalid table", (function()
	rawget(1, "x")
end))
end))
	check("protected Luau stack overflow", (function()
	local hardCap = 25000
	local minimumDepth = 1024
	local calls = 0
	local expectedEnvironment
	local function descend(depth)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	calls = depth
	if not rawequal(getfenv(descend), expectedEnvironment) then
		error("__harbor_recursive_environment_split__", 0)
	end
	if depth >= hardCap then
		error("__harbor_depth_cap__", 0)
	end
	return descend(depth + 1) + 1
end
	expectedEnvironment = getfenv(descend)
	local thread = coroutine.create((function()
	local handlerCalls = 0
	local class = "other-error"
	local protected, transformed = xpcall((function()
	return descend(1)
end), (function(message)
	handlerCalls = handlerCalls + (1)
	local text = tostring(message)
	if string.find(text, "C stack overflow", 1, true) then
		class = "c-stack-overflow"
	elseif string.find(text, "stack overflow", 1, true) then
		class = "stack-overflow"
	elseif string.find(text, "__harbor_depth_cap__", 1, true) then
		class = "bounded-cap"
	end
	return string.reverse("deldnah")
end))
	return protected, transformed, class, handlerCalls
end))
	local resumed, protected, transformed, class, handlerCalls = coroutine.resume(thread)
	expect(resumed, "stack probe coroutine did not resume")
	expect(not protected, "recursive call unexpectedly completed")
	expect(transformed == "handled", "stack overflow handler result mismatch")
	expect(class == "stack-overflow", "wrong stack overflow class: " .. tostring(class))
	expect(handlerCalls == 1, "stack overflow handler count mismatch")
	expect(calls >= minimumDepth and calls < hardCap, "stack overflow depth was outside the bounded range")
	expect(coroutine.status(thread) == "dead", "stack probe coroutine did not terminate")
	local function smallRecursion(depth)
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	return (function() if depth == 0 then return 0 else return smallRecursion(depth - 1) + 1 end end)()
end
	local recovered, value = pcall(smallRecursion, 64)
	expect(recovered and value == 64, "VM did not recover after stack overflow")
end))
	check("constructor metadata", (function()
	checkNativeIntegrity("Path2DControlPoint.new", Path2DControlPoint.new, "new")
	checkNativeIntegrity("UDim.new", UDim.new, "new")
	checkNativeIntegrity("UDim2.new", UDim2.new, "new")
	checkNativeIntegrity("Vector2.new", Vector2.new, "new")
	checkNativeIntegrity("Vector3.new", Vector3.new, "new")
	checkNativeIntegrity("Instance.new", Instance.new, "new")
end))
	check("executor closure classification", (function()
	local environment = (function() if type_(getgenv) == "function" then return getgenv() else return getfenv(0) end end)()
	local isCClosure = rawget(environment, "iscclosure")
	local isLClosure = rawget(environment, "islclosure")
	local function localClosure()
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	return 17
end
	if isCClosure ~= nil then
		expect(type_(isCClosure) == "function", "iscclosure is not callable")
		expect(isCClosure(UDim2.new) and not isCClosure(localClosure), "iscclosure classification mismatch")
	end
	if isLClosure ~= nil then
		expect(type_(isLClosure) == "function", "islclosure is not callable")
		expect(not isLClosure(UDim2.new) and isLClosure(localClosure), "islclosure classification mismatch")
	end
end))
	check("function environments", (function()
	expect(type_(getfenv) == "function", "getfenv missing")
	expect(type_(setfenv) == "function", "setfenv missing")
	local globalEnvironment = getfenv(UDim2.new)
	expect(type_(globalEnvironment) == "table", "C function environment missing")
	local changedC = pcall(setfenv, UDim2.new, {})
	expect(not changedC, "setfenv changed a C closure")
	local function localClosure()
	if #("-- Protected by Krypthmor 1.0 --                            " .. "    ") ~= 64 then error("[ -$%{-~]", 0) end
	return true
end
	local privateEnvironment = { marker = "private" }
	setfenv(localClosure, privateEnvironment)
	expect(rawequal(getfenv(localClosure), privateEnvironment), "Luau closure environment identity split")
end))
	check("task closure metadata", (function()
	checkCMetadata("task.spawn", task.spawn, "spawn")
	checkCMetadata("task.defer", task.defer, "defer")
	checkCMetadata("task.delay", task.delay, "delay")
	checkCMetadata("task.wait", task.wait, "wait")
	checkCMetadata("task.cancel", task.cancel, "cancel")
end))
	check("task thread lifecycle", (function()
	local ran = false
	local completedThread = task.spawn((function(left, middle, right)
	ran = left == 17 and middle == nil and right == 29
end), 17, nil, 29)
	expect(ran, "task.spawn did not run immediately")
	expect(coroutine.status(completedThread) == "dead", "completed task.spawn thread was not dead")
	local suspendedThread = task.spawn((function()
	coroutine.yield()
end))
	expect(coroutine.status(suspendedThread) == "suspended", "yielding task.spawn thread was not suspended")
	task.cancel(suspendedThread)
	expect(coroutine.status(suspendedThread) == "dead", "task.cancel did not close a spawned thread")
	local delayedThread = task.delay(517, (function()
	error("delayed integrity callback ran before cancellation", 0)
end))
	expect(coroutine.status(delayedThread) == "suspended", "task.delay thread was not suspended")
	task.cancel(delayedThread)
	expect(coroutine.status(delayedThread) == "dead", "task.cancel did not close a delayed thread")
end))
	check("vector and Roblox datatype surface", (function()
	expect(type_(vector) == "table" and type_(vector.create) == "function", "vector.create missing")
	local nativeVector = vector.create(1.25, -2.5, 3.75)
	expect(typeof(nativeVector) == "Vector3", "vector.create result type mismatch")
	exact("vector.x", nativeVector.x, 1.25)
	exact("vector.y", nativeVector.y, -2.5)
	exact("vector.z", nativeVector.z, 3.75)
	local vector2Value = Vector2.new(3, 4)
	local vector3Value = Vector3.new(1, 2, 3)
	exact("Vector2 magnitude", vector2Value.Magnitude, 5)
	exactVector2("Vector2 addition", vector2Value + Vector2.new(2, -1), 5, 3)
	expect(vector3Value.X == 1 and vector3Value.Y == 2 and vector3Value.Z == 3, "Vector3 components mismatch")
end))
	check("extended Roblox datatype semantics", (function()
	local transform = CFrame.new(1, 2, 3) * CFrame.Angles(0, math.pi / 2, 0)
	near("CFrame.Position.X", transform.Position.X, 1, 1e-06)
	near("CFrame.Position.Y", transform.Position.Y, 2, 1e-06)
	near("CFrame.Position.Z", transform.Position.Z, 3, 1e-06)
	local transformedPoint = transform:PointToWorldSpace(Vector3.new(1, 0, 0))
	near("CFrame point X", transformedPoint.X, 1, 1e-06)
	near("CFrame point Y", transformedPoint.Y, 2, 1e-06)
	near("CFrame point Z", transformedPoint.Z, 2, 1e-06)
	local color = Color3.fromRGB(255, 128, 0)
	near("Color3.R", color.R, 1, 1e-06)
	near("Color3.G", color.G, 128 / 255, 1e-06)
	near("Color3.B", color.B, 0, 1e-06)
	local cyan = Color3.fromHSV(0.5, 1, 1)
	near("Color3 HSV R", cyan.R, 0, 1e-06)
	near("Color3 HSV G", cyan.G, 1, 1e-06)
	near("Color3 HSV B", cyan.B, 1, 1e-06)
	local rectangle = Rect.new(Vector2.new(1, 2), Vector2.new(4, 6))
	expect(rectangle.Min == Vector2.new(1, 2) and rectangle.Max == Vector2.new(4, 6), "Rect endpoints mismatch")
	expect(rectangle.Width == 3 and rectangle.Height == 4, "Rect dimensions mismatch")
	local range = NumberRange.new(-2, 7)
	expect(range.Min == -2 and range.Max == 7, "NumberRange bounds mismatch")
end))
	check("JSON serialization semantics", (function()
	local httpService = game:GetService("HttpService")
	local encoded = httpService:JSONEncode({ number = 17, boolean = true, string = "integrity", array = { "a", "b", "c" } })
	local decoded = httpService:JSONDecode(encoded)
	expect(decoded.number == 17 and decoded.boolean == true, "JSON scalar round-trip mismatch")
	expect(decoded.string == "integrity", "JSON string round-trip mismatch")
	expect(#decoded.array == 3 and decoded.array[1] == "a" and decoded.array[3] == "c", "JSON array round-trip mismatch")
end))
	check("DateTime UTC semantics", (function()
	local timestamp = 1704164645123
	local dateTime = DateTime.fromUnixTimestampMillis(timestamp)
	expect(dateTime.UnixTimestampMillis == timestamp, "DateTime millisecond round-trip mismatch")
	local universal = dateTime:ToUniversalTime()
	expect(universal.Year == 2024 and universal.Month == 1 and universal.Day == 2 and universal.Hour == 3 and universal.Minute == 4 and universal.Second == 5 and universal.Millisecond == 123, "DateTime UTC component mismatch")
end))
	check("signal and connection identity", (function()
	local event = Instance.new("BindableEvent")
	local first = event.Event
	local second = event.Event
	expect(first == second, "repeated signal lookup lost semantic identity")
	expect(not rawequal(first, second), "repeated signal lookup reused raw userdata identity")
	expect(typeof(first) == "RBXScriptSignal", "signal typeof mismatch")
	local firstConnect = first.Connect
	local secondConnect = second.Connect
	expect(not rawequal(firstConnect, secondConnect), "Connect lookup reused native closure identity")
	checkNativeIntegrity("RBXScriptSignal.Connect A", firstConnect, "Connect")
	checkNativeIntegrity("RBXScriptSignal.Connect B", secondConnect, "Connect")
	local connection = first:Connect((function()

end))
	local disconnect = connection.Disconnect
	checkNativeIntegrity("RBXScriptConnection.Disconnect", disconnect, "Disconnect")
	expect(connection.Connected == true, "new connection is disconnected")
	local missingSelf = pcall(connection.Disconnect)
	expect(not missingSelf, "Disconnect accepted a missing receiver")
	expect(connection.Connected == true, "missing-receiver call changed connection state")
	connection:Disconnect()
	expect(connection.Connected == false, "Disconnect did not clear Connected")
	connection:Disconnect()
	event:Destroy()
end))
	check("BindableFunction invocation", (function()
	local bindable = Instance.new("BindableFunction")
	bindable.OnInvoke = (function(left, right)
	return left + right, nil, left * right
end)
	local sum, middle, product = bindable:Invoke(6, 7)
	expect(sum == 13 and middle == nil and product == 42, "BindableFunction return pack mismatch")
	bindable:Destroy()
end))
	check("RunService context", (function()
	local runService = game:GetService("RunService")
	checkNativeIntegrity("RunService.IsStudio", runService.IsStudio, "IsStudio")
	checkNativeIntegrity("RunService.IsClient", runService.IsClient, "IsClient")
	checkNativeIntegrity("RunService.IsServer", runService.IsServer, "IsServer")
	local isStudio = runService:IsStudio()
	local isClient = runService:IsClient()
	local isServer = runService:IsServer()
	expect(type_(isStudio) == "boolean", "IsStudio did not return boolean")
	expect(type_(isClient) == "boolean", "IsClient did not return boolean")
	expect(type_(isServer) == "boolean", "IsServer did not return boolean")
	expect(not (isClient and isServer) or isStudio, "non-Studio runtime reports both client and server")
	expect(not pcall(runService.IsStudio), "IsStudio accepted dot-call without receiver")
	expect(not pcall(runService.IsClient), "IsClient accepted dot-call without receiver")
	expect(not pcall(runService.IsServer), "IsServer accepted dot-call without receiver")
end))
	check("attribute snapshot and reparenting", (function()
	local firstParent = Instance.new("Folder")
	local secondParent = Instance.new("Folder")
	local child = Instance.new("Folder")
	child.Name = "lock tf in stop logging ts bruh"
	child:SetAttribute("TestAttrAlpha", "verified")
	child:SetAttribute("TestAttrBeta", "verified")
	child:SetAttribute("TestAttrGamma", 100)
	child:SetAttribute("TestAttrDelta", 100)
	local snapshot = child:GetAttributes()
	expect(snapshot["TestAttrAlpha"] == "verified" and snapshot["TestAttrBeta"] == "verified" and snapshot["TestAttrGamma"] == 100 and snapshot["TestAttrDelta"] == 100, "attribute snapshot mismatch")
	snapshot["TestAttrAlpha"] = "changed"
	local getAttribute = child:GetAttribute("label")
	expect(getAttribute == nil and child:GetAttribute("TestAttrAlpha") == "verified", "attribute snapshot aliased live state")
	child.Parent = firstParent
	expect(firstParent:FindFirstChild("lock tf in stop logging ts bruh") == child, "first parent lookup mismatch")
	child.Parent = secondParent
	expect(firstParent:FindFirstChild("lock tf in stop logging ts bruh") == nil, "old parent retained reparented child")
	expect(secondParent:FindFirstChild("lock tf in stop logging ts bruh") == child and child.Parent == secondParent, "new parent lookup mismatch")
	firstParent:Destroy()
	secondParent:Destroy()
end))
	check("Enum behavior", (function()
	local enumType = Enum.HumanoidStateType
	checkNativeIntegrity("EnumType.FromName", enumType.FromName, "FromName")
	checkNativeIntegrity("EnumType.FromValue", enumType.FromValue, "FromValue")
	expect(not rawequal(enumType.FromName, enumType.FromName), "FromName lookup should produce a fresh closure")
	expect(not rawequal(enumType.FromValue, enumType.FromValue), "FromValue lookup should produce a fresh closure")
	expect(enumType:FromName("X") == nil, "unknown Enum name did not return nil")
	expect(enumType:FromValue(0) == Enum.HumanoidStateType.FallingDown, "Enum value 0 mismatch")
	expect(typeof(Enum.HumanoidStateType.FallingDown) == "EnumItem", "Enum item typeof mismatch")
	expect(not pcall(enumType.FromName), "FromName accepted a missing receiver")
	expect(not pcall(enumType.FromValue), "FromValue accepted a missing receiver")
end))
	check("Instance lifecycle", (function()
	local folder = Instance.new("Folder")
	checkNativeIntegrity("Instance.IsA", folder.IsA, "IsA")
	checkCMetadata("Instance.Destroy", folder.Destroy, "Destroy")
	checkCMetadata("Instance.GetChildren", folder.GetChildren, "GetChildren")
	checkCMetadata("DataModel.GetService", game.GetService, "GetService")
	folder.Name = "still logging ts bruh?"
	expect(folder:IsA("Folder"), "Folder:IsA('Folder') failed")
	expect(folder:IsA("Instance"), "Folder:IsA('Instance') failed")
	expect(not folder:IsA("Part"), "Folder:IsA('Part') succeeded")
	folder:SetAttribute("TestAttrOne", 17)
	folder:SetAttribute("TestAttrTwo", 17)
	folder:Destroy()
	expect(folder.Parent == nil, "destroyed reference retained Parent")
	expect(folder.Name == "still logging ts bruh?", "destroyed reference lost Name")
	local markerValue = folder:GetAttribute("marker")
	local getChildren = folder:GetChildren()
	expect(markerValue == nil and folder:GetAttribute("TestAttrOne") == 17 and folder:GetAttribute("TestAttrTwo") == 17, "destroyed reference lost attributes")
	expect(#getChildren == 0, "destroyed reference returned children")
end))
	check("destroyed parent behavior", (function()
	local parent = Instance.new("Folder")
	parent.Name = "just leave bruh quit already"
	parent:Destroy()
	local assignedChild = Instance.new("Folder")
	assignedChild.Name = "get tf out bruh stop logging ts"
	local assigned = pcall((function()
	assignedChild.Parent = parent
end))
	local constructed, constructedChild = pcall(Instance.new, "Folder", parent)
	expect(assigned and assignedChild.Parent == parent, "assignment rejected a destroyed parent reference")
	expect(constructed and constructedChild.Parent == parent, "Instance.new rejected a destroyed parent reference")
	expect(parent:FindFirstChild("get tf out bruh stop logging ts") == assignedChild, "destroyed parent lost assigned child")
	expect(#parent:GetChildren() == 2, "destroyed parent child registry mismatch")
	assignedChild:Destroy()
	constructedChild:Destroy()
end))
	check("Enum Axis behavior", (function()
	local axis = Enum.Axis.X
	expect(axis.Name == "X" and axis.Value == 0, "Enum.Axis.X fields mismatch")
	expect(axis.EnumType == Enum.Axis, "Enum.Axis.X EnumType mismatch")
	expect(typeof(axis) == "EnumItem" and tostring(axis) == "Enum.Axis.X", "Enum.Axis.X identity mismatch")
	expect(axis:IsA("Axis"), "Enum.Axis.X failed IsA('Axis')")
	expect(not axis:IsA("EnumItem") and not axis:IsA("X"), "Enum.Axis.X accepted an invalid IsA class")
	expect(Enum.Axis:FromName("X") == axis, "Enum.Axis FromName mismatch")
	expect(Enum.Axis:FromValue(0) == axis, "Enum.Axis FromValue mismatch")
	expect(Enum.Axis:FromName("__missing") == nil, "Enum.Axis accepted an unknown name")
	expect(Enum.Axis:FromValue(-999) == nil, "Enum.Axis accepted an unknown value")
end))
	check("Path2D release-729 precision", (function()
	local holder = Instance.new("ScreenGui")
	holder.Name = "get tf outta here"
	holder.Parent = game:GetService("StarterGui")
	local frame = Instance.new("Frame")
	frame.Size = UDim2.fromOffset(100, 100)
	frame.Parent = holder
	local path = Instance.new("Path2D")
	path.Parent = frame
	local zero = UDim2.new()
	local ok, result = pcall((function()
	path:SetControlPoints({ Path2DControlPoint.new(UDim2.new(0.125, -5, 0, -2), UDim2.new(0, 4, 0, 7), zero), Path2DControlPoint.new(UDim2.new(0, -9, 0.1875, 1), zero, UDim2.new(0, 7, 0, 6)), Path2DControlPoint.new(UDim2.new(0, 3, 0.25, -8), UDim2.new(0, 4, 0, -2), zero), Path2DControlPoint.new(UDim2.new(0, 0, 0, -1), UDim2.new(0, 5, 0, -7), zero), Path2DControlPoint.new(UDim2.new(0, -3, 0.25, -6), zero, zero) })
	return { length = path:GetLength(), tangent = path:GetTangentOnCurve(0.699999988079071), arcPositionA = path:GetPositionOnCurveArcLength(0.7142857313156128), arcPositionB = path:GetPositionOnCurveArcLength(0.8888888955116272), arcTangentA = path:GetTangentOnCurveArcLength(0.8666666746139526), arcTangentB = path:GetTangentOnCurveArcLength(0.6153846383094788), endpoint = path:GetPositionOnCurveArcLength(1) }
end))
	holder:Destroy()
	expect(ok, result)
	near("Path2D length", result.length, 86.37268829345703, 1e-05)
	nearVector2("Path2D tangent", result.tangent, -7.19999885559082, 1.1999969482421875, 1e-07)
	nearUDim2("Path2D arc A", result.arcPositionA, 0.030102645978331566, 0, -0.01087619736790657, 0, 5e-08)
	nearUDim2("Path2D arc B", result.arcPositionB, -0.01576382666826248, 0, 0.09509218484163284, 0, 5e-08)
	nearVector2("Path2D arc tangent A", result.arcTangentA, -3, 20, 1e-07)
	nearVector2("Path2D arc tangent B", result.arcTangentB, 0.8667373657226562, -35.676513671875, 1e-07)
	nearUDim2("Path2D endpoint wrap", result.endpoint, 0.07500000298023224, 0, -0.019999999552965164, 0, 5e-08)
end))
	if failures > 0 or EdG ~= EdG_expected then
		return false, EdG
	end
	return true, EdG
end
	local guard_ok, guard_result, __KRYPTH_EDG_VALUE = pcall(__KRYPTH_TAMPER_EXEC)
	if not guard_ok or guard_result ~= true then
		warn("[Krypthmor 1.0] Environment Check Failed")
		return
	end
	__KRYPTH_EDG_RUNTIME_KEY = __KRYPTH_EDG_VALUE
	warn("[Krypthmor 1.0] Environment Tested")
end
end)
if not __KRYPTH_GUARD_OK then
	__KRYPTH_WARN("[Krypthmor 1.0] Environment Check Failed")
end
`)}
  local guardConfig = {
    LuaVersion = ${d(e.luaVersion)},
    PrettyPrint = false,
    VarNamePrefix = "",
    Seed = ${Math.max(1,Math.floor(e.seed))},
    NameGenerator = "MangledShuffled",
    Steps = {
      { Name = "EncryptStrings", Settings = { HoistVmStrings = true } },
      { Name = "ConstantArray", Settings = { Threshold = 1, StringsOnly = true, Shuffle = true, Rotate = true, LocalWrapperThreshold = 0 } },
      { Name = "ProxifyLocals", Settings = { LiteralType = "string" } },
      { Name = "SplitStrings", Settings = { Threshold = 1, MinLength = 2, MaxLength = 6, ConcatenationType = "custom", CustomFunctionType = "global" } },
      { Name = "NumbersToExpressions", Settings = { Threshold = 0.15, NumberRepresentationMutation = true } },
    },
  }
  local guardOutput = Prometheus.Pipeline:fromConfig(guardConfig):apply(guardSource, "krypthmor_guard.lua")
  local config = {
    LuaVersion = ${d(e.luaVersion)},
    PrettyPrint = false,
    VarNamePrefix = "",
    Seed = ${Math.max(1,Math.floor(e.seed))},
    NameGenerator = "MangledShuffled",
    Steps = {
      { Name = "Vmify", Settings = {} },
      { Name = "AntiTamper", Settings = { UseDebug = false } },
      { Name = "EncryptStrings", Settings = { HoistVmStrings = true } },
      { Name = "ConstantArray", Settings = { Threshold = 1, StringsOnly = true, Shuffle = true, Rotate = true, LocalWrapperThreshold = 0 } },
      { Name = "Cff", Settings = { ExcludeVm = true } },
      { Name = "ProxifyLocals", Settings = { LiteralType = "string" } },
      { Name = "SplitStrings", Settings = { Threshold = 1, MinLength = 2, MaxLength = 6, ConcatenationType = "custom", CustomFunctionType = "global" } },
      { Name = "NumbersToExpressions", Settings = { Threshold = 0.15, NumberRepresentationMutation = true } },
    },
  }
  source = ${d(`-- anti-env / anti-hook / anti-tamper core (baked in before obfuscation)
local function _spin() while true do end end

local function _sget(fn)
    local ok, s = pcall(function()
        if debug and debug.getinfo then
            local i = debug.getinfo(fn, "S")
            return i and i.source or ""
        end
        if debug and debug.info then
            return debug.info(fn, "s") or ""
        end
        return ""
    end)
    if not ok or type(s) ~= "string" then return "" end
    return (s:gsub("^=", ""))
end

local function _src_here()
    local ok, s = pcall(function()
        if debug and debug.getinfo then
            local i = debug.getinfo(1, "S")
            return i and i.source or ""
        end
        if debug and debug.info then
            return debug.info(1, "s") or ""
        end
        return ""
    end)
    if not ok or type(s) ~= "string" then return "" end
    return (s:gsub("^=", ""))
end

local SNAP = {}
local function snapshot()
    local env = getfenv and getfenv(0) or _ENV
    if not env then return true end
    local top = { "print", "warn", "tostring", "tonumber", "type", "select",
        "pairs", "ipairs", "next", "pcall", "error", "assert", "unpack" }
    for i = 1, #top do
        local k = top[i]
        local v = env[k]
        if type(v) == "function" then
            local s = _sget(v)
            if s ~= "" and s ~= "[C]" and not s:find("^@") then error("hook") end
            SNAP[#SNAP + 1] = { env = env, key = k, val = v }
        end
    end
    local subs = { { "string", "sub" }, { "string", "gsub" }, { "string", "find" },
        { "string", "rep" }, { "string", "byte" }, { "string", "format" },
        { "math", "floor" }, { "math", "random" }, { "math", "abs" },
        { "table", "insert" }, { "table", "concat" }, { "table", "unpack" } }
    for i = 1, #subs do
        local t, k = subs[i][1], subs[i][2]
        local tbl = env[t]
        if type(tbl) == "table" then
            local v = tbl[k]
            if type(v) == "function" then
                local s = _sget(v)
                if s ~= "" and s ~= "[C]" and not s:find("^@") then error("hook") end
                SNAP[#SNAP + 1] = { env = env, tbl = t, key = k, val = v }
            end
        end
    end
    return true
end

local function verify()
    for i = 1, #SNAP do
        local e = SNAP[i]
        local cur
        if e.tbl then
            local holder = e.env[e.tbl]
            cur = type(holder) == "table" and holder[e.key] or nil
        else
            cur = e.env[e.key]
        end
        if cur ~= e.val then return false end
    end
    return true
end

local function detect()
    local ok, hit = pcall(function()
        if tick then
            local t = tick()
            if t > 0 and t < 1703000000 then return true end
        end
        if typeof and game and typeof(game) == "userdata" then return true end
        if getfenv then
            if pcall(getfenv, 9999) then return true end
            if debug and debug.getinfo then
                local i = debug.getinfo(getfenv, "S")
                if i and i.what ~= "C" then return true end
            end
        end
        if getgenv and getfenv and getgenv() == getfenv(0) then return true end
        local src = _src_here()
        if src:find("deobf", 1, true) or src:find("envlog", 1, true)
            or src:match("^A:") or src:match("^C:") or src:match("^/tmp/")
            or src:match("^/home/") or src:match("^/var/") then
            return true
        end
        if isexecutorclosure and not isexecutorclosure(print) then return true end
        return false
    end)
    if not ok or hit == true then return true end
    return false
end

if not pcall(snapshot) then _spin() end
if detect() then _spin() end

local function _bg()
    local wait = task and task.wait or wait
    if not wait then return end
    while true do
        pcall(wait, 10)
        local ok, clean = pcall(verify)
        if not ok or clean == false or detect() then _spin() end
    end
end
pcall(function()
    if task and task.spawn then task.spawn(_bg) else coroutine.wrap(_bg)() end
end)
`)} .. "\\n" .. source
`:`
  local config = {}
  for key, value in pairs(Prometheus.Presets[preset]) do
    config[key] = value
  end
`}

  config.LuaVersion = ${d(e.luaVersion)}
  ${e.useLuaEPipeline?``:`config.PrettyPrint = ${e.prettyPrint?`true`:`false`}`}
  config.Seed = ${Math.max(1,Math.floor(e.seed))}

  local output = Prometheus.Pipeline:fromConfig(config):apply(source, filename)
  if guardOutput ~= "" and type(guardOutput) == "string" then
    return guardOutput .. "\\n" .. output
  end
  return output
end, debug.traceback)

return { ok = ok, output = ok and outputOrError or "", error = ok and "" or outputOrError, logs = logs }
`}function v(e){return`
local logs = {}
local unpackFn = table.unpack or unpack
local function pushLog(level, ...)
  local parts = {}
  for i = 1, select("#", ...) do
    parts[#parts + 1] = tostring(select(i, ...))
  end
  if type(_G.__prometheusPushLog) == "function" then
    _G.__prometheusPushLog(level, unpackFn(parts))
  end
  logs[#logs + 1] = { level = level, message = table.concat(parts, " ") }
end

print = function(...)
  pushLog("info", ...)
end

warn = function(...)
  pushLog("warn", ...)
end

local ok, err = xpcall(function()
  local chunk, loadErr = load(${d(e.source)}, ${d(e.filename)}, "t")
  if not chunk then
    error(loadErr)
  end
  local ret = chunk()
  local mt = type(ret) == "table" and getmetatable(ret) or nil
  if type(ret) == "function" or (type(mt) == "table" and type(mt.__call) == "function") then
    ret()
  end
end, debug.traceback)

if not ok then
  pushLog("error", err)
end

return { ok = ok, output = "", error = ok and "" or err, logs = logs }
`}function y(e){return Array.isArray(e)?e.map(e=>({level:e.level===`warn`||e.level===`error`||e.level===`debug`?e.level:`info`,message:String(e.message??``)})):[]}async function b(e){let t=[],n=null;try{n=await new(await(h()))(m(l)).createEngine({openStandardLibs:!0});let t=_(e),r=await n.doString(t);if(r.ok===!1)return{ok:!1,error:String(r.error??`Prometheus failed`),logs:y(r.logs)};let i=String(r.output??``);return e.useLuaEPipeline&&(i=`return setmetatable({}, {__call = function(...) ${i} end})`),i=f+`--// This file was protected by Krypthmor 1.0 --
`+i,{ok:!0,output:i,logs:y(r.logs)}}catch(e){return{ok:!1,error:e instanceof Error?e.message:String(e),logs:t}}finally{n?.global.close()}}async function x(e,t){let n=null;try{n=await new(await(h()))(m(l)).createEngine({openStandardLibs:!0}),t&&n.global.set?.(`__prometheusPushLog`,(e,...n)=>{t({level:e===`warn`||e===`error`||e===`debug`?e:`info`,message:n.map(e=>String(e)).join(` `)})});let r=await n.doString(v(e));return r.ok===!1?{ok:!1,error:String(r.error??`Script execution failed`),logs:y(r.logs)}:{ok:!0,output:f+String(r.output??``),logs:y(r.logs)}}catch(e){return{ok:!1,error:e instanceof Error?e.message:String(e),logs:[]}}finally{n?.global.close()}}export{c as n,x as runLuaScript,b as runPrometheus,o as t};