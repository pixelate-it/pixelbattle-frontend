precision mediump float;

uniform sampler2D uSampler;

uniform vec2 uHolePos;
uniform vec2 uHoleSize;

in vec2 vTextureCoord;

void main()
{
    vec4 color = texture(uSampler, vTextureCoord);

    bool inside =
        vTextureCoord.x >= uHolePos.x &&
        vTextureCoord.x <= uHolePos.x + uHoleSize.x &&
        vTextureCoord.y >= uHolePos.y &&
        vTextureCoord.y <= uHolePos.y + uHoleSize.y;

    if (inside)
    {
        gl_FragColor = color;
    }
    else
    {
        gl_FragColor = vec4(color.rgb - 0.3, color.a);
    }
}