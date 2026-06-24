precision mediump float;

uniform vec2 uHolePos;
uniform vec2 uHoleSize;

out vec4 finalColor;

void main()
{
    bool inside =
        gl_FragCoord.x >= uHolePos.x &&
        gl_FragCoord.x <= uHolePos.x + uHoleSize.x &&
        gl_FragCoord.y >= uHolePos.y &&
        gl_FragCoord.y <= uHolePos.y + uHoleSize.y;

    if (inside) {
        discard;
    }
    finalColor = vec4(0.0, 0.0, 0.0, 0.75);
}
