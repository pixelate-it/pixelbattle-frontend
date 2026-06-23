precision mediump float;

uniform vec2 uHolePos;
uniform vec2 uHoleSize;
uniform vec2 uResolution;

out vec4 finalColor;

void main()
{
    vec2 c_coord = gl_FragCoord.xy;

    c_coord.y = uResolution.y - c_coord.y;

    bool inside =
        c_coord.x >= uHolePos.x &&
        c_coord.x <= uHolePos.x + uHoleSize.x &&
        c_coord.y >= uHolePos.y &&
        c_coord.y <= uHolePos.y + uHoleSize.y;

    if (inside) {
        discard;
    }
    finalColor = vec4(0.0, 0.0, 0.0, 0.75);
}
