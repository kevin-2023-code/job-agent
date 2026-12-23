// The names places.mjs reads. Node knows every country's English name, and the Chinese, Japanese and
// Korean ones of the countries here; these add the other names, the states of the countries whose
// boards write them, the cities boards name with nothing beside them, and the regions postings hire across.

// One line a place: its code, its names, its cities. `=` stands between the names of one place. A
// city that several places have is in each of their lines.
export const PLACES = `
us us=usa=united states of america=america=米国=アメリカ=east coast=west coast=midwest=pacific northwest=new england
us-al alabama: birmingham, huntsville, montgomery
us-ak alaska: anchorage
us-az arizona: phoenix, scottsdale, tempe, chandler, tucson, glendale, peoria
us-ar arkansas: bentonville, little rock, fayetteville
us-ca california=加州=加利福尼亚=socal=norcal: san francisco=sf=south san francisco=旧金山=舊金山=三藩市=サンフランシスコ, los angeles=洛杉矶=洛杉磯, san diego=圣地亚哥, san jose=圣何塞=聖荷西, palo alto, mountain view=mt view=mtn view, menlo park, sunnyvale, santa clara, cupertino, redwood city, san mateo, foster city, oakland, berkeley, emeryville, fremont, san leandro, alameda, pleasanton, livermore, stanford, irvine, costa mesa, santa monica, culver city, pasadena, glendale, burbank, torrance, el segundo, beverly hills, calabasas, long beach, santa barbara, ventura, carlsbad, poway, sacramento, fresno, richmond, ontario ca
us-co colorado: denver, boulder, colorado springs, fort collins=ft collins, aurora
us-ct connecticut: stamford, hartford, new haven, greenwich, westport
us-de delaware: wilmington
us-dc district of columbia: washington dc=district of columbia=washington=华盛顿=華盛頓
us-fl florida=佛罗里达: miami, tampa, orlando, jacksonville, fort lauderdale=ft lauderdale, boca raton, st petersburg=saint petersburg
us-ga georgia: atlanta, alpharetta, columbus
us-hi hawaii: honolulu
us-id idaho: boise, meridian
us-il illinois=伊利诺伊: chicago=芝加哥, naperville, oak brook, peoria, aurora
us-in indiana: indianapolis, lafayette
us-ia iowa: des moines
us-ks kansas: kansas city, wichita, overland park
us-ky kentucky: louisville, lexington
us-la louisiana: new orleans=nola, baton rouge, lafayette, alexandria
us-me maine: portland
us-md maryland: baltimore, bethesda, rockville, gaithersburg, annapolis, columbia
us-ma massachusetts=麻省=马萨诸塞: boston=波士顿=波士頓, cambridge, waltham, somerville, burlington, lexington, needham, worcester, framingham
us-mi michigan: detroit, ann arbor, grand rapids, novi
us-mn minnesota: minneapolis, st paul=saint paul, rochester
us-ms mississippi
us-mo missouri: st louis=saint louis, kansas city, columbia
us-mt montana: bozeman
us-ne nebraska: omaha, lincoln
us-nv nevada: las vegas=vegas, reno, henderson
us-nh new hampshire
us-nj new jersey=新泽西: jersey city, hoboken, newark, princeton
us-nm new mexico: albuquerque, santa fe
us-ny new york=纽约州=紐約州=纽约=紐約=ニューヨーク: new york=nyc=new york city=manhattan=brooklyn=queens=bronx=staten island=long island city=纽约=紐約=ニューヨーク, buffalo, rochester, syracuse, albany, white plains, long island
us-nc north carolina: raleigh, charlotte, durham, research triangle, cary, wilmington, greensboro, fayetteville
us-nd north dakota: fargo
us-oh ohio: columbus, cleveland, cincinnati, dayton, akron
us-ok oklahoma: oklahoma city, tulsa
us-or oregon: portland, hillsboro, beaverton
us-pa pennsylvania: philadelphia=philly, pittsburgh, king of prussia, conshohocken, malvern
us-pr puerto rico: san juan
us-ri rhode island: providence
us-sc south carolina: charleston, greenville, columbia
us-sd south dakota: sioux falls
us-tn tennessee: nashville, memphis, knoxville, chattanooga
us-tx texas=德州=得州=德克萨斯=得克萨斯: austin=奥斯汀, dallas, houston, san antonio, fort worth=ft worth, plano, irving, arlington, frisco, round rock, southlake, lubbock, el paso
us-ut utah: salt lake city, lehi, provo, draper, west jordan, south jordan, park city, ogden
us-vt vermont: burlington
us-va virginia: arlington, reston, mclean, tysons=tysons corner, herndon, richmond, fairfax, alexandria, chantilly, norfolk, virginia beach
us-wa washington=华盛顿州=華盛頓州: seattle=西雅图=西雅圖=シアトル, bellevue, redmond, kirkland, tacoma, spokane, bothell, bellingham
us-wv west virginia: charleston
us-wi wisconsin: madison, milwaukee, green bay
us-wy wyoming
ca-on ontario=ontario ca: toronto=gta=多伦多=多倫多=トロント, ottawa, waterloo, kitchener, mississauga, markham, brampton, oakville, hamilton, guelph, windsor
ca-qc quebec: montreal=蒙特利尔, quebec city, laval, gatineau
ca-bc british columbia: vancouver=温哥华=溫哥華=バンクーバー, burnaby, surrey, richmond, victoria, kelowna
ca-ab alberta: calgary, edmonton
ca-mb manitoba: winnipeg
ca-sk saskatchewan: saskatoon, regina
ca-ns nova scotia: halifax
ca-nb new brunswick
ca-nl newfoundland: st john's
ca-pe prince edward island: charlottetown
ca-yt yukon
gb uk=gb=great britain=britain
gb-eng england=英格兰=英格蘭: london=伦敦=倫敦=ロンドン, manchester=曼彻斯特, birmingham, cambridge=剑桥, oxford, bristol, leeds, liverpool, newcastle, nottingham, sheffield, brighton, milton keynes, reading, southampton, portsmouth, coventry, leicester, york, slough, guildford, surrey, swindon, basingstoke, telford, norwich, exeter, cheltenham, worcester, lincoln, windsor
gb-sct scotland=苏格兰=蘇格蘭: edinburgh=爱丁堡, glasgow, aberdeen, dundee
gb-wls wales: cardiff, swansea
gb-nir northern ireland: belfast
ie: dublin=都柏林, cork, galway, limerick
fr: paris=ile de france=巴黎=パリ, lyon, toulouse, marseille, nantes, bordeaux, lille, grenoble, rennes, montpellier, strasbourg, nice, rouen, angers, brest, reims, nancy, sophia antipolis
de deutschland=deutschlandweit=bundesweit: berlin=柏林=ベルリン, munich=munchen=muenchen=慕尼黑=ミュンヘン, hamburg=汉堡, cologne=koln=koeln, frankfurt=法兰克福, stuttgart, dusseldorf=duesseldorf, leipzig, dresden, nuremberg=nurnberg=nuernberg, hanover=hannover, karlsruhe, heidelberg, bonn, potsdam, darmstadt, mannheim, walldorf, aachen, bremen, essen, dortmund, bochum, duisburg, munster=muenster, bielefeld, paderborn, wolfsburg, braunschweig, kiel, freiburg, ulm, augsburg, regensburg, erlangen, ingolstadt, wiesbaden, mainz, jena
at osterreich=osterreichweit: vienna=wien, graz, linz, salzburg, innsbruck, klagenfurt
ch schweiz=suisse=svizzera=schweizweit: zurich=zuerich=苏黎世, geneva=geneve=genf=日内瓦, basel=bale, lausanne, bern=berne, zug, lucerne=luzern, lugano, winterthur, st gallen=sankt gallen
nl nederland=holland: amsterdam=阿姆斯特丹, rotterdam, utrecht, eindhoven, the hague=den haag, delft, groningen, leiden, haarlem, arnhem, nijmegen, breda, tilburg, maastricht, amersfoort, hilversum, amstelveen, veldhoven
be belgique=belgie: brussels=bruxelles=brussel, antwerp=antwerpen, ghent=gent, leuven, liege, mechelen
es espana: madrid=马德里, barcelona=巴塞罗那, valencia, malaga, seville=sevilla, bilbao, zaragoza, cordoba, alicante, granada, palma, murcia
pt: lisbon=lisboa, porto, braga, coimbra, aveiro
it italia: milan=milano, rome=roma, turin=torino, florence=firenze, naples=napoli, bologna, venice=venezia, padua=padova, genoa=genova, verona, trento, trieste, bari, catania
pl polska: warsaw=warszawa, krakow=cracow, wroclaw, gdansk, gdynia, poznan, lodz, katowice, szczecin, lublin
cz czech republic=czech=cesko: prague=praha, brno, ostrava
sk: bratislava, kosice
hu: budapest, debrecen, szeged
ro: bucharest=bucuresti, cluj, iasi, timisoara, brasov, sibiu
bg: sofia, plovdiv, varna
gr: athens, thessaloniki
hr: zagreb, rijeka
si: ljubljana, maribor
rs: belgrade=beograd, novi sad
ba bosnia=herzegovina: sarajevo
mk: skopje
al: tirana
md: chisinau
by: minsk, brest
ua україна: kyiv=kiev, lviv, kharkiv, odesa=odessa, dnipro
ru россия: moscow=москва, st petersburg=saint petersburg, novosibirsk
ee: tallinn, tartu
lv: riga
lt: vilnius, kaunas
fi suomi: helsinki, espoo, tampere, oulu, turku
se sverige: stockholm=斯德哥尔摩, gothenburg=goteborg, malmo, lund, uppsala, linkoping, solna, kista
no norge: oslo, bergen, trondheim, stavanger
dk danmark: copenhagen=kobenhavn, aarhus, odense, aalborg
is: reykjavik
cy: limassol, nicosia, larnaca
mt: valletta
tr turkey=turkiye: istanbul, ankara, izmir
ge: tbilisi, batumi
am: yerevan
az: baku
kz: almaty, astana
uz: tashkent
il ישראל: tel aviv=תל אביב, jerusalem, haifa, herzliya, petah tikva, ramat gan, raanana=ra'anana, netanya, kfar saba, rehovot
ae uae: dubai=迪拜, abu dhabi, sharjah
sa ksa: riyadh, jeddah, dhahran
qa: doha
bh: manama
jo: amman
lb: beirut
eg: cairo, alexandria
za: cape town, johannesburg, pretoria, durban, stellenbosch
ng: lagos, abuja
ke: nairobi, mombasa
ug: kampala
rw: kigali
et: addis ababa
gh: accra
ma: casablanca, rabat
tn: tunis
na namibia
in: bangalore=bengaluru=班加罗尔, hyderabad, mumbai=navi mumbai, delhi=new delhi, pune, chennai, gurgaon=gurugram, noida, kolkata, ahmedabad, kochi, jaipur, coimbatore, trivandrum=thiruvananthapuram, indore, chandigarh, mohali, nagpur, vadodara, lucknow, mysore=mysuru, visakhapatnam, thane
pk: karachi, lahore, islamabad
bd: dhaka
lk: colombo
np: kathmandu
cn 中国: beijing=北京, shanghai=上海, shenzhen=深圳, guangzhou=广州=廣州, hangzhou=杭州, chengdu=成都, suzhou=苏州, nanjing=南京, wuhan=武汉, xian=xi'an=西安, tianjin=天津, chongqing=重庆, dalian=大连, qingdao=青岛, xiamen=厦门, hefei=合肥, zhuhai=珠海, dongguan=东莞, changsha=长沙, ningbo=宁波, wuxi=无锡
hk hong kong=香港: hong kong=香港
mo macau=macao=澳门=澳門
tw 台湾=臺灣: taipei=台北=臺北, hsinchu=新竹, taichung=台中, kaohsiung=高雄, tainan=台南
jp 日本: tokyo=東京=东京, osaka=大阪, kyoto=京都, fukuoka=福岡, yokohama=横浜, nagoya=名古屋, sapporo=札幌, kobe=神戸, kawasaki=川崎
kr korea=republic of korea=한국=대한민국: seoul=서울=首尔=首爾=ソウル, busan=부산, pangyo=판교, seongnam=성남, suwon=수원, daejeon=대전, incheon=인천
sg singapore=新加坡: singapore=新加坡
my: kuala lumpur=吉隆坡, penang, johor bahru, petaling jaya, cyberjaya
id: jakarta, bandung, surabaya, yogyakarta, bali
th: bangkok=曼谷, chiang mai
vn viet nam: ho chi minh city=ho chi minh=hcmc=saigon, hanoi, da nang
ph: manila, makati, taguig, cebu, quezon city
kh: phnom penh
au new south wales=queensland=tasmania: sydney=悉尼=雪梨=シドニー, melbourne=墨尔本=墨爾本, brisbane, perth, adelaide, canberra, hobart, newcastle, wollongong, geelong, gold coast, victoria
nz: auckland, wellington, christchurch, hamilton
mx baja california: mexico city=ciudad de mexico=cdmx, guadalajara, monterrey, queretaro, puebla, merida, tijuana
br brasil: sao paulo, rio de janeiro, belo horizonte, curitiba, florianopolis, porto alegre, recife, campinas, brasilia, fortaleza, salvador
ar: buenos aires, cordoba
cl: santiago
co: bogota=bogota dc, medellin
pe: lima
ec: quito, guayaquil
ve: caracas
uy: montevideo
py: asuncion
cr: san jose
do: santo domingo
tt trinidad
`;

// A name for the cities around one, all in the same state.
export const METROS = `
dc metro=dc area=dmv=washington metro: washington dc
dfw=dallas fort worth=dallas ft worth: dallas, fort worth, plano, irving, arlington, frisco, southlake
chicagoland=chicago metro: chicago, naperville, oak brook
twin cities: minneapolis, st paul
puget sound: seattle, bellevue, redmond, kirkland, bothell, tacoma
research triangle=research triangle park=rtp: raleigh, durham, cary
bay area=silicon valley=旧金山湾区=硅谷: san francisco, san jose, oakland, berkeley, emeryville, palo alto, mountain view, menlo park, sunnyvale, santa clara, cupertino, redwood city, san mateo, foster city, fremont, san leandro, alameda, pleasanton, livermore, stanford
`;

// Regions: countries, or regions named above them. `~` marks a time zone or a short form that
// stands for its region only when no place is named: "Grand Est, France" is no EST.
export const REGIONS = `
eu=european union=欧盟=歐盟: at be bg hr cy cz dk ee fi fr de gr hu ie it lv lt lu mt nl pl pt ro sk si es se
europe=european=欧洲=歐洲=ヨーロッパ=~cet=~cest=~eet: eu gb ch no is li ua rs al ba mk me md mc
mena=middle east=中东=中東: ae sa qa kw bh om jo lb il eg ma tn dz tr
africa=african: za ng ke gh eg ma tn dz et rw ug tz sn ci
emea: europe mena africa
dach: de at ch
nordics=nordic=scandinavia: se no dk fi is
benelux: be nl lu
baltics: ee lv lt
eastern europe=central europe=cee: pl cz sk hu ro bg hr si rs ua ee lv lt md
north america=北美=namer=~na=~est=~edt=~cst=~cdt=~mst=~mdt=~pst=~pdt=~eastern time=~central time=~mountain time=~pacific time: us ca mx
latam=latin america=south america=central america: mx br ar cl co pe uy py bo ec ve cr pa gt sv hn ni do
americas=amer: north_america latam
apac=apj=asia pacific=asia=亚太=亞太=亚洲=亞洲: in sg jp kr cn hk tw my id th vn ph bd pk lk au nz
southeast asia=东南亚=東南亞: sg my id th vn ph
anz: au nz
`;

// Three-letter country codes some boards write: "Pune, IND".
export const LONG_CODES = `are ae arg ar aus au aut at bel be bgd bd bra br can ca che ch chl cl chn cn col co cri cr cze cz deu de dnk dk
egy eg esp es fin fi fra fr gbr gb grc gr hkg hk hun hu idn id ind in irl ie isr il ita it jpn jp ken ke kor kr lka lk mar ma
mex mx mys my nga ng nld nl nor no nzl nz pak pk per pe phl ph pol pl prt pt qat qa rou ro sau sa sgp sg swe se tha th tur tr
twn tw ukr ua vnm vn zaf za
nsw au vic au qld au tas au act au`;

// Codes Node has a name for that are no country today, that boards use for something else (NA, TV, the
// farm road in "1530 FM 973"), or that are in the table above.
export const NO_COUNTRY = 'an bu cs dd dy eu ez fm fx hv na nh pr qo rh su tp tv uk un vd xa xb yd yu zr zz';
// Codes a country writes after its own towns that are a US state's or a Canadian province's too:
// "Milano, MI", "Eindhoven, NB". After any other country's town they are the state: "Dublin, OH".
export const LOCAL_CODES = `it: al ar ca co ct me mi mn mo ms mt or pa ri tn va vt; nl: fl nb nh ut; in: ar ga mn or tn
br: al ma ms mt pa pe sc; au: nt wa; ch: ar ne; mx: bc co mi mo nl; es: ar ct ga md nc ri; ie: co ky mn mo; ro: ar ct il ms nt
pl: ma sk; cn: hi nm sc sd; co: dc; ve: dc`;
// What some boards call a city, always in capitals: "SEA, SF, NYC, CHI".
export const CITY_CODES = 'sea seattle, chi chicago, atl atlanta, den denver, bos boston, slc salt lake city, lax los angeles, sfo san francisco, ssf san francisco, tor toronto';
// Codes that are words too: a place only when set apart, "Bangalore, IN".
export const WORD_CODES = 'am at be hi id in is it la ma me my no ok on or pa so to';

// Words in a location that name no place.
export const NO_PLACE = `virtual anywhere worldwide world wide global globally international distributed fully full only first friendly
in within from the of or based job jobs work working hybrid on site onsite office offices inoffice multiple various several all any
other location locations cities countries states flexible eligible ok possible optional preferred available nationwide countrywide
tbd tba time part contract permanent hq headquarter headquarters metro metropolitan area region greater downtown central north
south east west northern southern eastern western zone zones timezone timezones hour hours employee employees worker workers resident residents
candidate candidates city town state campus main head travel required offsite hub field corporate`;
